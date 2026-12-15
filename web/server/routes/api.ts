import { Router } from 'express';
import type { AuthStore } from '../db/authStore';
import { tenantLgpdRepository } from '../db/lgpdStore';
import type { UserDatabases } from '../db/userDb';
import { asyncRoute, HttpError, requireAuth } from '../middleware/auth';
import {
  appointmentsRepository,
  attachmentsRepository,
  AttachmentTooLargeError,
  backupService,
  calculationsRepository,
  catalogEntry,
  computeLocally,
  consultationsRepository,
  IncompleteInputsError,
  InvalidBackupError,
  MEASUREMENT_FIELDS,
  mealPlansRepository,
  patientsRepository,
  settingsRepository,
  tasksRepository,
  type AppointmentStatus,
  type ConsultationKind,
  type MealPlanKind,
  type MeasurementField,
  type Sex,
  type TaskFilter,
} from '../shared';

const VALID_SEX = new Set<Sex>(['male', 'female']);
const VALID_CONSULTATION_KINDS = new Set<ConsultationKind>(['consulta', 'retorno', 'avaliacao']);
const VALID_APPOINTMENT_STATUS = new Set<AppointmentStatus>(['agendado', 'realizado', 'cancelado', 'faltou']);
const VALID_MEAL_PLAN_KINDS = new Set<MealPlanKind>(['plano', 'recordatorio']);
const VALID_TASK_FILTERS = new Set<TaskFilter>(['pendentes', 'concluidas', 'todas']);

const ALLOWED_SETTING_KEYS = new Set([
  'profile',
  'onboarding_done',
  'privacy_accepted_version',
  'theme',
  'last_backup_at',
  'calculator_profiles',
  'calculator_audience',
]);

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function optStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

function optNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function createApiRouter(auth: AuthStore, userDbs: UserDatabases): Router {
  const router = Router();
  router.use(requireAuth);

  // ── Dashboard ─────────────────────────────────────────────────────────────
  router.get(
    '/dashboard',
    asyncRoute(async (req, res) => {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();

      const data = await userDbs.run(req.user!.id, async (db) => {
        const patients = patientsRepository(db);
        const appointments = appointmentsRepository(db);
        const tasks = tasksRepository(db);
        const calculations = calculationsRepository(db);
        const settings = settingsRepository(db);

        const [
          todayAppointments,
          upcomingAppointments,
          openTasks,
          openTasksCount,
          recentPatients,
          patientCount,
          favorites,
          mostUsedSlugs,
          appSettings,
        ] = await Promise.all([
          appointments.listBetween(startOfToday, startOfTomorrow),
          appointments.upcoming(now.toISOString(), 5),
          tasks.list('pendentes'),
          tasks.countOpen(),
          patients.recent(5),
          patients.count(),
          settings.favoriteSlugs(),
          calculations.mostUsedSlugs(6),
          settings.all(),
        ]);

        return {
          todayAppointments,
          upcomingAppointments,
          openTasks: openTasks.slice(0, 5),
          openTasksCount,
          recentPatients,
          patientCount,
          favorites,
          mostUsedSlugs,
          settings: appSettings,
        };
      });

      res.json(data);
    }),
  );

  // ── Patients ──────────────────────────────────────────────────────────────
  router.get(
    '/patients',
    asyncRoute(async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const recent = req.query.recent ? Number(req.query.recent) : 0;

      const list = await userDbs.run(req.user!.id, (db) => {
        const repo = patientsRepository(db);
        return recent > 0 ? repo.recent(Math.min(recent, 50)) : repo.list(search);
      });
      res.json({ patients: list });
    }),
  );

  router.post(
    '/patients',
    asyncRoute(async (req, res) => {
      const name = str(req.body?.name);
      const birth_date = str(req.body?.birth_date);
      const sex = str(req.body?.sex) as Sex;

      if (name.length < 2) throw new HttpError(400, 'Informe o nome do paciente.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) throw new HttpError(400, 'Data de nascimento inválida (use AAAA-MM-DD).');
      if (!VALID_SEX.has(sex)) throw new HttpError(400, 'Sexo inválido.');

      const id = await userDbs.run(req.user!.id, async (db) => {
        const createdId = await patientsRepository(db).create({
          name,
          birth_date,
          sex,
          phone: optStr(req.body?.phone),
          email: optStr(req.body?.email),
          cpf: optStr(req.body?.cpf),
          notes: optStr(req.body?.notes),
        });
        await tenantLgpdRepository(db).recordAccessLog({
          action: 'patient_created',
          entityType: 'patient',
          entityId: createdId,
          summary: 'Cadastrou nova ficha clínica de paciente.',
        });
        return createdId;
      });
      const patient = await userDbs.run(req.user!.id, (db) => patientsRepository(db).get(id));
      res.status(201).json({ id, patient });
    }),
  );

  router.get(
    '/patients/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const payload = await userDbs.run(req.user!.id, async (db) => {
        const patients = patientsRepository(db);
        const patient = await patients.get(id);
        if (!patient) return null;
        const consultations = consultationsRepository(db);
        const [counts, latestMeasurements] = await Promise.all([
          patients.recordCounts(id),
          consultations.latestMeasurements(id),
        ]);
        return { patient, counts, latestMeasurements };
      });
      if (!payload) throw new HttpError(404, 'Paciente não encontrado.');
      res.json(payload);
    }),
  );

  router.put(
    '/patients/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const name = str(req.body?.name);
      const birth_date = str(req.body?.birth_date);
      const sex = str(req.body?.sex) as Sex;

      if (name.length < 2) throw new HttpError(400, 'Informe o nome do paciente.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) throw new HttpError(400, 'Data de nascimento inválida.');
      if (!VALID_SEX.has(sex)) throw new HttpError(400, 'Sexo inválido.');

      const patient = await userDbs.run(req.user!.id, async (db) => {
        const repo = patientsRepository(db);
        if (!(await repo.get(id))) return null;
        await repo.update(id, {
          name,
          birth_date,
          sex,
          phone: optStr(req.body?.phone),
          email: optStr(req.body?.email),
          cpf: optStr(req.body?.cpf),
          notes: optStr(req.body?.notes),
        });
        return repo.get(id);
      });
      if (!patient) throw new HttpError(404, 'Paciente não encontrado.');
      res.json({ patient });
    }),
  );

  router.delete(
    '/patients/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      await userDbs.run(req.user!.id, async (db) => {
        await patientsRepository(db).remove(id);
        await tenantLgpdRepository(db).recordAccessLog({
          action: 'patient_deleted',
          entityType: 'patient',
          entityId: id,
          summary: 'Eliminou permanentemente ficha de paciente e registros vinculados (Art. 18, VI).',
        });
      });
      res.json({ ok: true });
    }),
  );

  router.get(
    '/patients/:id/evolution',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const field = str(req.query.field) as MeasurementField;
      if (!MEASUREMENT_FIELDS.includes(field)) {
        throw new HttpError(400, 'Medida inválida.');
      }
      const series = await userDbs.run(req.user!.id, (db) =>
        consultationsRepository(db).measurementSeries(id, field),
      );
      res.json({ field, series });
    }),
  );

  // ── Consultations ─────────────────────────────────────────────────────────
  router.get(
    '/patients/:patientId/consultations',
    asyncRoute(async (req, res) => {
      const patientId = String(req.params.patientId);
      const list = await userDbs.run(req.user!.id, (db) =>
        consultationsRepository(db).listByPatient(patientId),
      );
      res.json({ consultations: list });
    }),
  );

  router.get(
    '/consultations/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const consultation = await userDbs.run(req.user!.id, (db) => consultationsRepository(db).get(id));
      if (!consultation) throw new HttpError(404, 'Atendimento não encontrado.');
      res.json({ consultation });
    }),
  );

  router.post(
    '/consultations',
    asyncRoute(async (req, res) => {
      const patient_id = str(req.body?.patient_id);
      const occurred_at = str(req.body?.occurred_at) || new Date().toISOString();
      const kind = (str(req.body?.kind) || 'consulta') as ConsultationKind;

      if (!patient_id) throw new HttpError(400, 'Informe o paciente.');
      if (!VALID_CONSULTATION_KINDS.has(kind)) throw new HttpError(400, 'Tipo de atendimento inválido.');

      const id = await userDbs.run(req.user!.id, async (db) => {
        if (!(await patientsRepository(db).get(patient_id))) {
          throw new HttpError(404, 'Paciente não encontrado.');
        }
        return consultationsRepository(db).create({
          patient_id,
          occurred_at,
          kind,
          complaint: optStr(req.body?.complaint),
          notes: optStr(req.body?.notes),
          plan: optStr(req.body?.plan),
          weight_kg: optNum(req.body?.weight_kg),
          height_cm: optNum(req.body?.height_cm),
          waist_cm: optNum(req.body?.waist_cm),
          hip_cm: optNum(req.body?.hip_cm),
          head_circumference_cm: optNum(req.body?.head_circumference_cm),
        });
      });

      const consultation = await userDbs.run(req.user!.id, (db) => consultationsRepository(db).get(id));
      res.status(201).json({ id, consultation });
    }),
  );

  router.put(
    '/consultations/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const occurred_at = str(req.body?.occurred_at);
      const kind = (str(req.body?.kind) || 'consulta') as ConsultationKind;

      if (!occurred_at) throw new HttpError(400, 'Informe a data do atendimento.');
      if (!VALID_CONSULTATION_KINDS.has(kind)) throw new HttpError(400, 'Tipo de atendimento inválido.');

      const consultation = await userDbs.run(req.user!.id, async (db) => {
        const repo = consultationsRepository(db);
        const existing = await repo.get(id);
        if (!existing) return null;
        await repo.update(id, {
          patient_id: existing.patient_id,
          occurred_at,
          kind,
          complaint: optStr(req.body?.complaint),
          notes: optStr(req.body?.notes),
          plan: optStr(req.body?.plan),
          weight_kg: optNum(req.body?.weight_kg),
          height_cm: optNum(req.body?.height_cm),
          waist_cm: optNum(req.body?.waist_cm),
          hip_cm: optNum(req.body?.hip_cm),
          head_circumference_cm: optNum(req.body?.head_circumference_cm),
        });
        return repo.get(id);
      });
      if (!consultation) throw new HttpError(404, 'Atendimento não encontrado.');
      res.json({ consultation });
    }),
  );

  router.delete(
    '/consultations/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => consultationsRepository(db).remove(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  // ── Calculations ──────────────────────────────────────────────────────────
  router.get(
    '/calculations',
    asyncRoute(async (req, res) => {
      const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : '';
      const limit = Math.min(Number(req.query.limit ?? 20) || 20, 100);
      const list = await userDbs.run(req.user!.id, (db) => {
        const repo = calculationsRepository(db);
        return patientId ? repo.listByPatient(patientId) : repo.recent(limit);
      });
      res.json({ calculations: list });
    }),
  );

  router.get(
    '/calculations/most-used',
    asyncRoute(async (req, res) => {
      const slugs = await userDbs.run(req.user!.id, (db) => calculationsRepository(db).mostUsedSlugs(6));
      res.json({ slugs });
    }),
  );

  router.post(
    '/calculations',
    asyncRoute(async (req, res) => {
      const slug = str(req.body?.calculator_slug);
      const inputs = req.body?.inputs;
      const patient_id = optStr(req.body?.patient_id);
      const consultation_id = optStr(req.body?.consultation_id);

      const entry = catalogEntry(slug);
      if (!entry) throw new HttpError(400, `Calculadora desconhecida: ${slug}.`);
      if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) {
        throw new HttpError(400, 'Dados de entrada inválidos.');
      }

      // Recalcula no servidor com a mesma fórmula auditada — nunca grava números não verificados.
      let outcome;
      try {
        outcome = computeLocally(slug, inputs as Record<string, unknown>);
      } catch (error) {
        if (error instanceof IncompleteInputsError) {
          throw new HttpError(422, error.message);
        }
        throw new HttpError(400, 'Não foi possível calcular com esses dados.');
      }

      const id = await userDbs.run(req.user!.id, (db) =>
        calculationsRepository(db).create({
          patient_id,
          consultation_id,
          calculator_slug: slug,
          calculator_name: entry.name,
          inputs: inputs as Record<string, unknown>,
          values: outcome.values,
          classification: outcome.classification,
          formula_version: outcome.formulaVersion,
        }),
      );

      res.status(201).json({ id, outcome });
    }),
  );

  router.delete(
    '/calculations/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => calculationsRepository(db).remove(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  // ── Attachments ───────────────────────────────────────────────────────────
  router.get(
    '/patients/:patientId/attachments',
    asyncRoute(async (req, res) => {
      const list = await userDbs.run(req.user!.id, (db) =>
        attachmentsRepository(db).listByPatient(String(req.params.patientId)),
      );
      res.json({ attachments: list });
    }),
  );

  router.get(
    '/attachments/:id/content',
    asyncRoute(async (req, res) => {
      const attId = String(req.params.id);
      const file = await userDbs.run(req.user!.id, async (db) => {
        const content = await attachmentsRepository(db).content(attId);
        if (content) {
          await tenantLgpdRepository(db).recordAccessLog({
            action: 'attachment_downloaded',
            entityType: 'attachment',
            entityId: attId,
            summary: 'Realizou download de anexo clínico da ficha do paciente.',
          });
        }
        return content;
      });
      if (!file) throw new HttpError(404, 'Anexo não encontrado.');

      const buffer = Buffer.from(file.content_base64, 'base64');
      const safeName = file.name.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    }),
  );

  router.post(
    '/patients/:patientId/attachments',
    asyncRoute(async (req, res) => {
      const patient_id = String(req.params.patientId);
      const name = str(req.body?.name);
      const mime_type = optStr(req.body?.mime_type);
      const content_base64 = typeof req.body?.content_base64 === 'string' ? req.body.content_base64 : '';

      if (!name || !content_base64) throw new HttpError(400, 'Arquivo inválido.');
      const size_bytes = Buffer.byteLength(content_base64, 'base64');

      try {
        const id = await userDbs.run(req.user!.id, async (db) => {
          if (!(await patientsRepository(db).get(patient_id))) {
            throw new HttpError(404, 'Paciente não encontrado.');
          }
          return attachmentsRepository(db).create({
            patient_id,
            name,
            mime_type,
            size_bytes,
            content_base64,
          });
        });
        res.status(201).json({ id });
      } catch (error) {
        if (error instanceof AttachmentTooLargeError) {
          throw new HttpError(413, error.message);
        }
        throw error;
      }
    }),
  );

  router.delete(
    '/attachments/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => attachmentsRepository(db).remove(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  // ── Meal Plans ────────────────────────────────────────────────────────────
  router.get(
    '/meal-plans',
    asyncRoute(async (req, res) => {
      const patientId = typeof req.query.patientId === 'string' && req.query.patientId ? req.query.patientId : undefined;
      const list = await userDbs.run(req.user!.id, (db) => mealPlansRepository(db).list(patientId));
      res.json({ mealPlans: list });
    }),
  );

  router.get(
    '/meal-plans/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const payload = await userDbs.run(req.user!.id, async (db) => {
        const repo = mealPlansRepository(db);
        const plan = await repo.get(id);
        if (!plan) return null;
        const items = await repo.items(id);
        return { plan, items };
      });
      if (!payload) throw new HttpError(404, 'Plano não encontrado.');
      res.json(payload);
    }),
  );

  router.post(
    '/meal-plans',
    asyncRoute(async (req, res) => {
      const title = str(req.body?.title);
      const kind = (str(req.body?.kind) || 'plano') as MealPlanKind;
      if (!title) throw new HttpError(400, 'Informe o título do plano.');
      if (!VALID_MEAL_PLAN_KINDS.has(kind)) throw new HttpError(400, 'Tipo de plano inválido.');

      const id = await userDbs.run(req.user!.id, (db) =>
        mealPlansRepository(db).create({
          patient_id: optStr(req.body?.patient_id),
          kind,
          title,
          target_kcal: optNum(req.body?.target_kcal),
          reference_date: optStr(req.body?.reference_date),
          notes: optStr(req.body?.notes),
        }),
      );
      const plan = await userDbs.run(req.user!.id, (db) => mealPlansRepository(db).get(id));
      res.status(201).json({ id, plan });
    }),
  );

  router.patch(
    '/meal-plans/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const plan = await userDbs.run(req.user!.id, async (db) => {
        const repo = mealPlansRepository(db);
        if (!(await repo.get(id))) return null;
        await repo.update(id, {
          ...(req.body?.title !== undefined ? { title: str(req.body.title) } : {}),
          ...(req.body?.target_kcal !== undefined ? { target_kcal: optNum(req.body.target_kcal) } : {}),
          ...(req.body?.reference_date !== undefined ? { reference_date: optStr(req.body.reference_date) } : {}),
          ...(req.body?.notes !== undefined ? { notes: optStr(req.body.notes) } : {}),
        });
        return repo.get(id);
      });
      if (!plan) throw new HttpError(404, 'Plano não encontrado.');
      res.json({ plan });
    }),
  );

  router.post(
    '/meal-plans/:id/duplicate',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const title = str(req.body?.title);
      if (!title) throw new HttpError(400, 'Informe o título da cópia.');
      const copyId = await userDbs.run(req.user!.id, (db) => mealPlansRepository(db).duplicate(id, title));
      res.status(201).json({ id: copyId });
    }),
  );

  router.delete(
    '/meal-plans/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => mealPlansRepository(db).remove(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  router.post(
    '/meal-plans/:id/items',
    asyncRoute(async (req, res) => {
      const planId = String(req.params.id);
      const meal = str(req.body?.meal);
      const food_id = Number(req.body?.food_id);
      const food_name = str(req.body?.food_name);
      const quantity_g = Number(req.body?.quantity_g);

      if (!meal || !Number.isInteger(food_id) || !food_name || !Number.isFinite(quantity_g) || quantity_g <= 0) {
        throw new HttpError(400, 'Dados do alimento inválidos.');
      }

      const id = await userDbs.run(req.user!.id, (db) =>
        mealPlansRepository(db).addItem(planId, {
          meal,
          food_id,
          food_name,
          quantity_g,
          household_measure: optStr(req.body?.household_measure),
        }),
      );
      res.status(201).json({ id });
    }),
  );

  router.patch(
    '/meal-plan-items/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const fields: { quantity_g?: number; household_measure?: string | null; meal?: string } = {};
      if (req.body?.quantity_g !== undefined) {
        const q = Number(req.body.quantity_g);
        if (!Number.isFinite(q) || q <= 0) throw new HttpError(400, 'Quantidade inválida.');
        fields.quantity_g = q;
      }
      if (req.body?.household_measure !== undefined) fields.household_measure = optStr(req.body.household_measure);
      if (req.body?.meal !== undefined) fields.meal = str(req.body.meal);

      await userDbs.run(req.user!.id, (db) => mealPlansRepository(db).updateItem(id, fields));
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/meal-plan-items/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => mealPlansRepository(db).removeItem(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  // ── Appointments ──────────────────────────────────────────────────────────
  router.get(
    '/appointments',
    asyncRoute(async (req, res) => {
      const from = typeof req.query.from === 'string' ? req.query.from : '';
      const to = typeof req.query.to === 'string' ? req.query.to : '';
      const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : '';
      const upcoming = req.query.upcoming ? Number(req.query.upcoming) : 0;

      const appointments = await userDbs.run(req.user!.id, (db) => {
        const repo = appointmentsRepository(db);
        if (patientId) return repo.listByPatient(patientId);
        if (from && to) return repo.listBetween(from, to);
        if (upcoming > 0) return repo.upcoming(new Date().toISOString(), Math.min(upcoming, 50));
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
        return repo.listBetween(start, end);
      });
      res.json({ appointments });
    }),
  );

  router.get(
    '/appointments/:id',
    asyncRoute(async (req, res) => {
      const appointment = await userDbs.run(req.user!.id, (db) =>
        appointmentsRepository(db).get(String(req.params.id)),
      );
      if (!appointment) throw new HttpError(404, 'Compromisso não encontrado.');
      res.json({ appointment });
    }),
  );

  router.post(
    '/appointments',
    asyncRoute(async (req, res) => {
      const title = str(req.body?.title);
      const starts_at = str(req.body?.starts_at);
      const duration_minutes = Math.max(5, Math.min(720, Number(req.body?.duration_minutes ?? 60) || 60));

      if (!title) throw new HttpError(400, 'Informe o título do compromisso.');
      if (!starts_at) throw new HttpError(400, 'Informe a data e hora.');

      const id = await userDbs.run(req.user!.id, (db) =>
        appointmentsRepository(db).create({
          title,
          patient_id: optStr(req.body?.patient_id),
          starts_at,
          duration_minutes,
          location: optStr(req.body?.location),
          notes: optStr(req.body?.notes),
          reminder_minutes: optNum(req.body?.reminder_minutes),
        }),
      );
      const appointment = await userDbs.run(req.user!.id, (db) => appointmentsRepository(db).get(id));
      res.status(201).json({ id, appointment });
    }),
  );

  router.put(
    '/appointments/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const title = str(req.body?.title);
      const starts_at = str(req.body?.starts_at);
      const duration_minutes = Math.max(5, Math.min(720, Number(req.body?.duration_minutes ?? 60) || 60));
      if (!title || !starts_at) throw new HttpError(400, 'Informe título, data e hora.');

      const appointment = await userDbs.run(req.user!.id, async (db) => {
        const repo = appointmentsRepository(db);
        if (!(await repo.get(id))) return null;
        await repo.update(id, {
          title,
          patient_id: optStr(req.body?.patient_id),
          starts_at,
          duration_minutes,
          location: optStr(req.body?.location),
          notes: optStr(req.body?.notes),
          reminder_minutes: optNum(req.body?.reminder_minutes),
        });
        return repo.get(id);
      });
      if (!appointment) throw new HttpError(404, 'Compromisso não encontrado.');
      res.json({ appointment });
    }),
  );

  router.patch(
    '/appointments/:id/status',
    asyncRoute(async (req, res) => {
      const status = str(req.body?.status) as AppointmentStatus;
      if (!VALID_APPOINTMENT_STATUS.has(status)) throw new HttpError(400, 'Status inválido.');
      await userDbs.run(req.user!.id, (db) =>
        appointmentsRepository(db).setStatus(String(req.params.id), status),
      );
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/appointments/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => appointmentsRepository(db).remove(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  // ── Tasks ─────────────────────────────────────────────────────────────────
  router.get(
    '/tasks',
    asyncRoute(async (req, res) => {
      const filter = (str(req.query.filter) || 'pendentes') as TaskFilter;
      const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : '';
      if (!VALID_TASK_FILTERS.has(filter)) throw new HttpError(400, 'Filtro inválido.');

      const tasks = await userDbs.run(req.user!.id, (db) => {
        const repo = tasksRepository(db);
        return patientId ? repo.listByPatient(patientId) : repo.list(filter);
      });
      res.json({ tasks });
    }),
  );

  router.get(
    '/tasks/:id',
    asyncRoute(async (req, res) => {
      const task = await userDbs.run(req.user!.id, (db) => tasksRepository(db).get(String(req.params.id)));
      if (!task) throw new HttpError(404, 'Tarefa não encontrada.');
      res.json({ task });
    }),
  );

  router.post(
    '/tasks',
    asyncRoute(async (req, res) => {
      const title = str(req.body?.title);
      if (!title) throw new HttpError(400, 'Informe o título da tarefa.');

      const id = await userDbs.run(req.user!.id, (db) =>
        tasksRepository(db).create({
          title,
          notes: optStr(req.body?.notes),
          due_at: optStr(req.body?.due_at),
          remind_at: optStr(req.body?.remind_at),
          patient_id: optStr(req.body?.patient_id),
        }),
      );
      const task = await userDbs.run(req.user!.id, (db) => tasksRepository(db).get(id));
      res.status(201).json({ id, task });
    }),
  );

  router.put(
    '/tasks/:id',
    asyncRoute(async (req, res) => {
      const id = String(req.params.id);
      const title = str(req.body?.title);
      if (!title) throw new HttpError(400, 'Informe o título da tarefa.');

      const task = await userDbs.run(req.user!.id, async (db) => {
        const repo = tasksRepository(db);
        if (!(await repo.get(id))) return null;
        await repo.update(id, {
          title,
          notes: optStr(req.body?.notes),
          due_at: optStr(req.body?.due_at),
          remind_at: optStr(req.body?.remind_at),
          patient_id: optStr(req.body?.patient_id),
        });
        return repo.get(id);
      });
      if (!task) throw new HttpError(404, 'Tarefa não encontrada.');
      res.json({ task });
    }),
  );

  router.patch(
    '/tasks/:id/done',
    asyncRoute(async (req, res) => {
      const done = Boolean(req.body?.done);
      await userDbs.run(req.user!.id, (db) => tasksRepository(db).setDone(String(req.params.id), done));
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/tasks/:id',
    asyncRoute(async (req, res) => {
      await userDbs.run(req.user!.id, (db) => tasksRepository(db).remove(String(req.params.id)));
      res.json({ ok: true });
    }),
  );

  // ── Settings & Favorites ──────────────────────────────────────────────────
  router.get(
    '/settings',
    asyncRoute(async (req, res) => {
      const payload = await userDbs.run(req.user!.id, async (db) => {
        const repo = settingsRepository(db);
        const [settings, favorites] = await Promise.all([repo.all(), repo.favoriteSlugs()]);
        return { settings, favorites };
      });
      res.json(payload);
    }),
  );

  router.patch(
    '/settings',
    asyncRoute(async (req, res) => {
      const patch = req.body;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new HttpError(400, 'Configurações inválidas.');
      }

      const settings = await userDbs.run(req.user!.id, async (db) => {
        const repo = settingsRepository(db);
        for (const [key, value] of Object.entries(patch)) {
          if (!ALLOWED_SETTING_KEYS.has(key)) continue;
          await repo.set(key as never, value as never);
          if (key === 'profile' && value && typeof value === 'object' && 'name' in value) {
            const name = str((value as { name?: string }).name);
            if (name.length >= 2) auth.updateName(req.user!.id, name);
          }
        }
        return repo.all();
      });
      res.json({ settings });
    }),
  );

  router.post(
    '/favorites/:slug/toggle',
    asyncRoute(async (req, res) => {
      const slug = String(req.params.slug);
      if (!catalogEntry(slug)) throw new HttpError(404, 'Calculadora não encontrada.');
      const favorited = await userDbs.run(req.user!.id, (db) => settingsRepository(db).toggleFavorite(slug));
      res.json({ favorited });
    }),
  );

  // ── Backup (compatível com o app Android/iOS) ─────────────────────────────
  router.post(
    '/backup/export',
    asyncRoute(async (req, res) => {
      const backup = await userDbs.run(req.user!.id, async (db) => {
        const data = await backupService(db).exportData();
        await settingsRepository(db).set('last_backup_at', data.exported_at);
        await tenantLgpdRepository(db).recordAccessLog({
          action: 'backup_exported',
          entityType: 'backup',
          summary: 'Exportou cópia completa de backup cifrável do consultório.',
        });
        return data;
      });
      res.json({ backup });
    }),
  );

  router.post(
    '/backup/restore',
    asyncRoute(async (req, res) => {
      const raw = typeof req.body?.backup === 'string' ? req.body.backup : JSON.stringify(req.body?.backup ?? {});
      try {
        await userDbs.run(req.user!.id, async (db) => {
          const svc = backupService(db);
          const parsed = svc.parse(raw);
          await svc.restore(parsed);
          await tenantLgpdRepository(db).recordAccessLog({
            action: 'backup_restored',
            entityType: 'backup',
            summary: 'Restaurou backup completo do banco SQLite do consultório.',
          });
        });
      } catch (error) {
        if (error instanceof InvalidBackupError) {
          throw new HttpError(400, error.message);
        }
        throw error;
      }
      res.json({ ok: true });
    }),
  );

  return router;
}
