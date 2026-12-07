import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import type { TimeOffDocumentSnapshot } from "@/schemas/time-off-document.schema";
import type { TimeOffRequestStatus } from "@/types/time-off";

export type LeaveDocumentContext = { status: TimeOffRequestStatus; cancelledAt: string | null; cancellationReason: string | null; rejectionReason: string | null };
const day = (value: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
const instant = (value: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(value)) + " WIB";

export function renderLeaveLetterPdf(s: TimeOffDocumentSnapshot, context: LeaveDocumentContext): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true,
      font: path.join(process.cwd(), "assets/fonts/NotoSans-Regular.ttf"),
      info: { Title: `Surat Permohonan Cuti - ${s.request.requestNumber}`, Author: s.company.name } });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk)); doc.once("error", reject); doc.once("end", () => resolve(Buffer.concat(chunks)));
    try {
      doc.registerFont("Regular", path.join(process.cwd(), "assets/fonts/NotoSans-Regular.ttf"));
      doc.registerFont("Bold", path.join(process.cwd(), "assets/fonts/NotoSans-Bold.ttf"));
      const left = 48, width = doc.page.width - 96, bottom = doc.page.height - 70;
      const invalid = context.status === "CANCELLED" || context.status === "REJECTED";
      const status = context.status === "CANCELLED" ? "DIBATALKAN - TIDAK BERLAKU" : context.status === "REJECTED" ? "DITOLAK - TIDAK BERLAKU" : s.type === "DRAFT" ? "DRAFT - BELUM DISETUJUI" : "FINAL - DISETUJUI";
      let y = 48;
      function header() {
        doc.image(path.join(process.cwd(), "assets/images/company-logo-1.png"), left, 38, { fit: [100, 50], align: "left", valign: "center" });
        doc.font("Bold").fontSize(13).fillColor("#253747").text(s.company.name, left + 115, 50, { width: width - 115, lineBreak: false });
        doc.strokeColor("#B69250").lineWidth(1).moveTo(left, 98).lineTo(left + width, 98).stroke();
        doc.font("Bold").fontSize(11).fillColor(invalid ? "#9B2727" : "#6B542C").text(status, left, 109, { width, lineBreak: false });
        y = 139;
      }
      function newPage() { doc.addPage(); header(); }
      function line(value: string, bold: boolean, size: number) {
        const height = size * 1.55;
        if (y + height > bottom) newPage();
        doc.font(bold ? "Bold" : "Regular").fontSize(size).fillColor("#253747").text(value, left, y, { width, lineBreak: false }); y += height;
      }
      // Explicit measured wrapping handles unbroken names/identifiers as well as long reasons.
      function text(value: string, bold = false, size = 10) {
        doc.font(bold ? "Bold" : "Regular").fontSize(size);
        for (const paragraph of value.split(/\r?\n/)) {
          let buffer = "";
          for (const word of paragraph.split(/\s+/)) {
            const candidate = buffer ? `${buffer} ${word}` : word;
            if (doc.widthOfString(candidate) <= width) { buffer = candidate; continue; }
            if (buffer) line(buffer, bold, size);
            buffer = "";
            doc.font(bold ? "Bold" : "Regular").fontSize(size);
            for (const char of word) {
              if (doc.widthOfString(buffer + char) > width) { line(buffer, bold, size); buffer = ""; }
              buffer += char;
            }
          }
          line(buffer || " ", bold, size);
        }
        y += 5;
      }
      function field(label: string, value: string) { text(label, true, 9); text(value); }
      header();
      text("SURAT PERMOHONAN CUTI", true, 16);
      field("Nomor Permohonan", s.request.requestNumber);
      if (s.type === "DRAFT") text("DRAFT - BELUM DISETUJUI. Dokumen ini bukan bukti persetujuan cuti.", true);
      if (invalid) text("Dokumen historis ini TIDAK BERLAKU sebagai izin cuti.", true);
      if (s.provenance.recovered) {
        text("DOKUMEN REKONSTRUKSI", true);
        text(`Disusun setelah peristiwa asli. Identitas pengajuan ${s.provenance.identity === "RECOVERY" ? "berasal dari profil yang tersedia saat rekonstruksi" : "dipertahankan dari snapshot pengajuan"} (${instant(s.provenance.identityCapturedAt)}), bukan klaim verifikasi identitas historis.`);
        if (s.provenance.approvalIdentity === "RECOVERY") text("Nama/jabatan pemberi persetujuan berasal dari akun saat rekonstruksi; identitas akun dan waktu persetujuan berasal dari catatan keputusan tersimpan.");
      }
      field("Nama Karyawan", s.employee.name);
      field("Nomor Karyawan", s.employee.employeeNumber ?? "Tidak tersedia");
      if (s.employee.position) field("Jabatan", s.employee.position);
      field("Jenis Cuti", "Cuti Tahunan");
      field("Periode Hak Cuti", `${day(s.request.periodStart)} - ${day(s.request.periodEnd)}`);
      field("Jumlah Hari", `${s.request.totalDays} hari`);
      text("Tanggal Cuti", true);
      s.request.leaveDates.forEach((d, i) => text(`${i + 1}. ${day(d)}`));
      field("Alasan Permohonan", s.request.reason);
      field("Waktu Pengajuan", instant(s.request.submittedAt));
      field("Diajukan melalui akun", s.request.submittedBy.name);
      text(s.provenance.submissionMode === "ADMIN_ON_BEHALF" ? "Permohonan diajukan ADMIN atas nama karyawan. Tidak menyatakan adanya tanda tangan pribadi karyawan." : s.provenance.submissionMode === "USER" ? "Permohonan diajukan melalui akun USER yang tercatat." : "Asal peran pengajuan historis tidak tercatat; akun pengaju ditampilkan sesuai relasi tersimpan.");
      if (s.type === "FINAL") {
        text(invalid ? "Catatan Persetujuan Sebelumnya (Tidak Berlaku)" : "Persetujuan Elektronik", true, 12);
        field("Disetujui oleh", s.approval.reviewer.name);
        field("Waktu Persetujuan", instant(s.approval.approvedAt));
        text("Dokumen ini disetujui secara elektronik melalui ETime.");
        text("Bukti persetujuan internal berdasarkan alur kerja ETime; bukan tanda tangan digital tersertifikasi.", false, 9);
      }
      if (context.status === "CANCELLED") {
        field("Pembatalan", context.cancelledAt ? instant(context.cancelledAt) : "Waktu tidak tersedia");
        field("Alasan Pembatalan", context.cancellationReason ?? "Tidak tersedia");
      }
      if (context.status === "REJECTED") field("Alasan Penolakan", context.rejectionReason ?? "Tidak tersedia");
      field("Snapshot dibuat", `${instant(s.generation.at)} oleh ${s.generation.actor.name}`);
      text("Status dokumen mengikuti catatan ETime saat diunduh. Salinan yang sudah diunduh tidak dapat ditarik kembali secara otomatis.", false, 9);
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i); doc.page.margins.bottom = 0;
        doc.font("Regular").fontSize(8).fillColor("#526575").text(`${status} | Halaman ${i - range.start + 1} / ${range.count}`, left, doc.page.height - 40, { width, align: "center", lineBreak: false });
      }
      doc.end();
    } catch (error) { doc.destroy(); reject(error); }
  });
}
