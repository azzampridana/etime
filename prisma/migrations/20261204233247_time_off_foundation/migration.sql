-- DropForeignKey
ALTER TABLE `attendance` DROP FOREIGN KEY `Attendance_userId_fkey`;

-- DropForeignKey
ALTER TABLE `auditlog` DROP FOREIGN KEY `AuditLog_actorId_fkey`;

-- DropForeignKey
ALTER TABLE `dailyreport` DROP FOREIGN KEY `DailyReport_attendanceId_fkey`;

-- DropForeignKey
ALTER TABLE `overtime` DROP FOREIGN KEY `Overtime_authorizationId_fkey`;

-- DropForeignKey
ALTER TABLE `overtimeauthorization` DROP FOREIGN KEY `OvertimeAuthorization_attendanceId_fkey`;

-- DropForeignKey
ALTER TABLE `overtimeauthorization` DROP FOREIGN KEY `OvertimeAuthorization_grantedById_fkey`;

-- DropForeignKey
ALTER TABLE `user` DROP FOREIGN KEY `User_workScheduleId_fkey`;

-- CreateTable
CREATE TABLE `time_off_period` (
    `id` CHAR(36) NOT NULL,
    `employeeId` CHAR(36) NOT NULL,
    `periodStart` DATE NOT NULL,
    `periodEnd` DATE NOT NULL,
    `startDateSnapshot` DATE NOT NULL,
    `eligibilityDate` DATE NOT NULL,
    `policyVersion` VARCHAR(20) NOT NULL,
    `monthlyAccrualDays` INTEGER NOT NULL,
    `annualEntitlementDays` INTEGER NOT NULL,
    `waitingPeriodMonths` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `time_off_period_employeeId_periodStart_key`(`employeeId`, `periodStart`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_off_request` (
    `id` CHAR(36) NOT NULL,
    `employeeId` CHAR(36) NOT NULL,
    `periodId` CHAR(36) NOT NULL,
    `requestNumber` VARCHAR(64) NOT NULL,
    `leaveType` ENUM('ANNUAL_LEAVE') NOT NULL DEFAULT 'ANNUAL_LEAVE',
    `totalDays` INTEGER NOT NULL,
    `reason` TEXT NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `version` INTEGER NOT NULL DEFAULT 1,
    `submittedById` CHAR(36) NOT NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedById` CHAR(36) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `rejectionReason` TEXT NULL,
    `cancelledById` CHAR(36) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancellationReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `time_off_request_requestNumber_key`(`requestNumber`),
    INDEX `time_off_request_employeeId_status_submittedAt_id_idx`(`employeeId`, `status`, `submittedAt`, `id`),
    INDEX `time_off_request_periodId_status_idx`(`periodId`, `status`),
    INDEX `time_off_request_status_submittedAt_id_idx`(`status`, `submittedAt`, `id`),
    INDEX `time_off_request_submittedById_idx`(`submittedById`),
    INDEX `time_off_request_reviewedById_idx`(`reviewedById`),
    INDEX `time_off_request_cancelledById_idx`(`cancelledById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_off_request_date` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `leaveDate` DATE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `time_off_request_date_leaveDate_idx`(`leaveDate`),
    UNIQUE INDEX `time_off_request_date_requestId_leaveDate_key`(`requestId`, `leaveDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_off_adjustment` (
    `id` CHAR(36) NOT NULL,
    `employeeId` CHAR(36) NOT NULL,
    `periodId` CHAR(36) NOT NULL,
    `adjustmentType` ENUM('GRANT', 'DEDUCTION', 'REVERSAL') NOT NULL,
    `reversalOfId` CHAR(36) NULL,
    `adjustmentDays` INTEGER NOT NULL,
    `reason` TEXT NOT NULL,
    `createdById` CHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `time_off_adjustment_employeeId_periodId_idx`(`employeeId`, `periodId`),
    INDEX `time_off_adjustment_periodId_createdAt_id_idx`(`periodId`, `createdAt`, `id`),
    INDEX `time_off_adjustment_createdById_idx`(`createdById`),
    INDEX `time_off_adjustment_reversalOfId_idx`(`reversalOfId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_off_document` (
    `id` CHAR(36) NOT NULL,
    `requestId` CHAR(36) NOT NULL,
    `type` ENUM('DRAFT', 'FINAL') NOT NULL,
    `version` INTEGER NOT NULL,
    `templateVersion` VARCHAR(50) NOT NULL,
    `snapshot` JSON NOT NULL,
    `generatedById` CHAR(36) NOT NULL,
    `generatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `time_off_document_generatedById_idx`(`generatedById`),
    UNIQUE INDEX `time_off_document_requestId_type_version_key`(`requestId`, `type`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `time_off_period` ADD CONSTRAINT `time_off_period_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_request` ADD CONSTRAINT `time_off_request_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_request` ADD CONSTRAINT `time_off_request_periodId_fkey` FOREIGN KEY (`periodId`) REFERENCES `time_off_period`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_request` ADD CONSTRAINT `time_off_request_submittedById_fkey` FOREIGN KEY (`submittedById`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_request` ADD CONSTRAINT `time_off_request_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_request` ADD CONSTRAINT `time_off_request_cancelledById_fkey` FOREIGN KEY (`cancelledById`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_request_date` ADD CONSTRAINT `time_off_request_date_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `time_off_request`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_adjustment` ADD CONSTRAINT `time_off_adjustment_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employee`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_adjustment` ADD CONSTRAINT `time_off_adjustment_periodId_fkey` FOREIGN KEY (`periodId`) REFERENCES `time_off_period`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_adjustment` ADD CONSTRAINT `time_off_adjustment_reversalOfId_fkey` FOREIGN KEY (`reversalOfId`) REFERENCES `time_off_adjustment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_adjustment` ADD CONSTRAINT `time_off_adjustment_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_document` ADD CONSTRAINT `time_off_document_requestId_fkey` FOREIGN KEY (`requestId`) REFERENCES `time_off_request`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `time_off_document` ADD CONSTRAINT `time_off_document_generatedById_fkey` FOREIGN KEY (`generatedById`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `user` ADD CONSTRAINT `user_workScheduleId_fkey` FOREIGN KEY (`workScheduleId`) REFERENCES `workschedule`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance` ADD CONSTRAINT `attendance_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `overtimeauthorization` ADD CONSTRAINT `overtimeauthorization_attendanceId_fkey` FOREIGN KEY (`attendanceId`) REFERENCES `attendance`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `overtimeauthorization` ADD CONSTRAINT `overtimeauthorization_grantedById_fkey` FOREIGN KEY (`grantedById`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `overtime` ADD CONSTRAINT `overtime_authorizationId_fkey` FOREIGN KEY (`authorizationId`) REFERENCES `overtimeauthorization`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dailyreport` ADD CONSTRAINT `dailyreport_attendanceId_fkey` FOREIGN KEY (`attendanceId`) REFERENCES `attendance`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `auditlog` ADD CONSTRAINT `auditlog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER TABLE `attendance` RENAME INDEX `Attendance_userId_checkOutAt_idx` TO `attendance_userId_checkOutAt_idx`;

-- RenameIndex
ALTER TABLE `attendance` RENAME INDEX `Attendance_userId_workDate_key` TO `attendance_userId_workDate_key`;

-- RenameIndex
ALTER TABLE `attendance` RENAME INDEX `Attendance_workDate_checkInAt_id_idx` TO `attendance_workDate_checkInAt_id_idx`;

-- RenameIndex
ALTER TABLE `auditlog` RENAME INDEX `AuditLog_actorId_createdAt_idx` TO `auditlog_actorId_createdAt_idx`;

-- RenameIndex
ALTER TABLE `auditlog` RENAME INDEX `AuditLog_createdAt_idx` TO `auditlog_createdAt_idx`;

-- RenameIndex
ALTER TABLE `auditlog` RENAME INDEX `AuditLog_entityType_entityId_createdAt_idx` TO `auditlog_entityType_entityId_createdAt_idx`;

-- RenameIndex
ALTER TABLE `dailyreport` RENAME INDEX `DailyReport_attendanceId_key` TO `dailyreport_attendanceId_key`;

-- RenameIndex
ALTER TABLE `overtime` RENAME INDEX `Overtime_authorizationId_key` TO `overtime_authorizationId_key`;

-- RenameIndex
ALTER TABLE `overtime` RENAME INDEX `Overtime_checkOutAt_idx` TO `overtime_checkOutAt_idx`;

-- RenameIndex
ALTER TABLE `overtimeauthorization` RENAME INDEX `OvertimeAuthorization_attendanceId_key` TO `overtimeauthorization_attendanceId_key`;

-- RenameIndex
ALTER TABLE `overtimeauthorization` RENAME INDEX `OvertimeAuthorization_grantedById_idx` TO `overtimeauthorization_grantedById_idx`;

-- RenameIndex
ALTER TABLE `user` RENAME INDEX `User_createdAt_id_idx` TO `user_createdAt_id_idx`;

-- RenameIndex
ALTER TABLE `user` RENAME INDEX `User_email_key` TO `user_email_key`;

-- RenameIndex
ALTER TABLE `user` RENAME INDEX `User_isActive_role_idx` TO `user_isActive_role_idx`;

-- RenameIndex
ALTER TABLE `user` RENAME INDEX `User_workScheduleId_idx` TO `user_workScheduleId_idx`;

-- RenameIndex
ALTER TABLE `workschedule` RENAME INDEX `WorkSchedule_name_key` TO `workschedule_name_key`;
