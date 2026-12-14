/**
 * Ponte para o código do app (mobile/src). A versão web não reimplementa nada
 * do que já é testado lá: o esquema do banco (migrações), os repositórios, o
 * formato de backup e as 55 calculadoras são os MESMOS arquivos do app.
 * Assim um backup do celular restaura na web (e vice-versa) e o servidor
 * recalcula cada resultado salvo com as fórmulas auditadas.
 */
export { migrate, SCHEMA_VERSION } from '../../mobile/src/data/db/migrations';
export type { SqlDatabase, SqlParam } from '../../mobile/src/data/db/types';
export { patientsRepository, type PatientInput } from '../../mobile/src/data/repositories/patients';
export {
  consultationsRepository,
  MEASUREMENT_FIELDS,
  type ConsultationInput,
} from '../../mobile/src/data/repositories/consultations';
export { calculationsRepository } from '../../mobile/src/data/repositories/calculations';
export {
  attachmentsRepository,
  AttachmentTooLargeError,
  MAX_ATTACHMENT_BYTES,
} from '../../mobile/src/data/repositories/attachments';
export { tasksRepository, type TaskFilter, type TaskInput } from '../../mobile/src/data/repositories/tasks';
export { appointmentsRepository, type AppointmentInput } from '../../mobile/src/data/repositories/appointments';
export { mealPlansRepository, type MealPlanInput, type MealPlanItemInput } from '../../mobile/src/data/repositories/mealPlans';
export { settingsRepository, type AppSettings } from '../../mobile/src/data/repositories/settings';
export { backupService, InvalidBackupError, type BackupFile } from '../../mobile/src/data/services/backupService';
export { computeLocally } from '../../mobile/src/domain/computeCalculation';
export { IncompleteInputsError } from '../../mobile/src/domain/calculators/types';
export { getCalculator } from '../../mobile/src/domain/calculators/registry';
export { catalogEntry } from '../../mobile/src/domain/catalog';
export { schemaToFields } from '../../mobile/src/domain/forms/schemaToFields';
export type { MeasurementField, AppointmentStatus, ConsultationKind, MealPlanKind, Sex } from '../../mobile/src/data/models';
