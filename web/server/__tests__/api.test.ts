import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app';
import type { ServerConfig } from '../config';
import { initSqlite } from '../db/sqlite';

const CSRF = { 'X-Requested-With': 'OpenNutriWeb' };

describe('OpenNutri BR Web API', () => {
  let tmpDir: string;
  let instance: AppInstance;

  beforeAll(async () => {
    await initSqlite();
  });

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opennutri-web-test-'));
    const config: ServerConfig = {
      port: 0,
      dataDir: tmpDir,
      production: false,
      allowRegistration: true,
      cookieSecure: false,
      sessionDays: 7,
      clientDist: path.join(tmpDir, 'no-dist'),
      trustProxy: false,
    };
    instance = createApp(config);
  });

  afterEach(() => {
    instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('isola dados entre nutricionistas diferentes (um SQLite por profissional)', async () => {
    const ana = request.agent(instance.app);
    const bruno = request.agent(instance.app);

    await ana
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Ana Silva', email: 'ana@clinica.br', password: 'senha-segura-1' })
      .expect(201);

    await bruno
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Bruno Costa', email: 'bruno@clinica.br', password: 'senha-segura-2' })
      .expect(201);

    const created = await ana
      .post('/api/patients')
      .set(CSRF)
      .send({ name: 'Maria Oliveira', birth_date: '1990-05-10', sex: 'female' })
      .expect(201);

    const anaList = await ana.get('/api/patients').expect(200);
    expect(anaList.body.patients).toHaveLength(1);
    expect(anaList.body.patients[0].id).toBe(created.body.id);

    const brunoList = await bruno.get('/api/patients').expect(200);
    expect(brunoList.body.patients).toHaveLength(0);

    await bruno.get(`/api/patients/${created.body.id}`).expect(404);
  });

  it('recalcula fórmulas auditadas no servidor e salva na ficha do paciente', async () => {
    const agent = request.agent(instance.app);
    await agent
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Nutri Teste', email: 'nutri@clinica.br', password: 'senha-segura-1' })
      .expect(201);

    const patient = await agent
      .post('/api/patients')
      .set(CSRF)
      .send({ name: 'João Santos', birth_date: '1988-03-12', sex: 'male' })
      .expect(201);

    const calc = await agent
      .post('/api/calculations')
      .set(CSRF)
      .send({
        patient_id: patient.body.id,
        calculator_slug: 'imc',
        inputs: { weight_kg: 77.5, height_m: 1.64 },
      })
      .expect(201);

    expect(calc.body.outcome.values.value).toBe(28.81);
    expect(calc.body.outcome.classification).toBe('sobrepeso');

    const saved = await agent.get(`/api/calculations?patientId=${patient.body.id}`).expect(200);
    expect(saved.body.calculations).toHaveLength(1);
    expect(saved.body.calculations[0].values.value).toBe(28.81);
  });

  it('exporta e restaura backup compatível com o app', async () => {
    const agent = request.agent(instance.app);
    await agent
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Clara Dias', email: 'clara@clinica.br', password: 'senha-segura-1' })
      .expect(201);

    const p = await agent
      .post('/api/patients')
      .set(CSRF)
      .send({ name: 'Lucas Lima', birth_date: '2018-07-20', sex: 'male' })
      .expect(201);

    await agent
      .post('/api/meal-plans')
      .set(CSRF)
      .send({ patient_id: p.body.id, kind: 'plano', title: 'Plano inicial', target_kcal: 1800 })
      .expect(201);

    const exported = await agent.post('/api/backup/export').set(CSRF).expect(200);
    expect(exported.body.backup.format).toBe('opennutri-br-backup');
    expect(exported.body.backup.data.patients).toHaveLength(1);
    expect(exported.body.backup.data.meal_plans).toHaveLength(1);

    await agent.delete(`/api/patients/${p.body.id}`).set(CSRF).expect(200);
    expect((await agent.get('/api/patients').expect(200)).body.patients).toHaveLength(0);

    await agent
      .post('/api/backup/restore')
      .set(CSRF)
      .send({ backup: exported.body.backup })
      .expect(200);

    expect((await agent.get('/api/patients').expect(200)).body.patients).toHaveLength(1);
    expect((await agent.get('/api/meal-plans').expect(200)).body.mealPlans).toHaveLength(1);
  });

  it('bloqueia mutações sem cabeçalho CSRF e acesso sem autenticação', async () => {
    await request(instance.app).get('/api/patients').expect(401);
    await request(instance.app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: '123' })
      .expect(403);
  });
});
