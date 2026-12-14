const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
process.env.DB_PATH = ':memory:';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fyglab-vid-'));
delete process.env.MP_ACCESS_TOKEN;

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../src/server');
const { db } = require('../src/db');
const { upgradeCatalog } = require('../src/catalog');

let server, base;
before(() => new Promise((r) => { server = createApp().listen(0, () => { base = `http://localhost:${server.address().port}/api`; r(); }); }));
after(() => { server.close(); fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, p, body, headers = {}) => {
    const isBuf = Buffer.isBuffer(body);
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body && (isBuf ? body : JSON.stringify(body)) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
}
const exId = (name) => db.prepare('SELECT id FROM exercises WHERE name=?').get(name).id;
// Cabecera MP4 válida ("ftyp") seguida de relleno
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(4000, 7)]);

test('catálogo: lugares, alternativas para casa y rutina en casa (idempotente)', () => {
  const ex = (n) => db.prepare('SELECT * FROM exercises WHERE name=?').get(n);
  assert.equal(ex('Press de banca').place, 'gimnasio');
  assert.equal(ex('Flexiones de brazos').place, 'ambos');
  assert.equal(ex('Hip thrust').home_alternative_id, exId('Puente de glúteos'));
  assert.ok(ex('Sentadilla con barra').key_points.includes('trapecios'));
  const before = db.prepare('SELECT COUNT(*) c FROM exercises').get().c;
  upgradeCatalog(); upgradeCatalog();
  assert.equal(db.prepare('SELECT COUNT(*) c FROM exercises').get().c, before, 'no duplica ejercicios');
  assert.equal(db.prepare(`SELECT COUNT(*) c FROM routines WHERE name='Full Body en casa'`).get().c, 1);
  // No pisa lo que el entrenador cambió
  db.prepare(`UPDATE exercises SET key_points='Mi clave' WHERE name='Plancha'`).run();
  upgradeCatalog();
  assert.equal(ex('Plancha').key_points, 'Mi clave');
});

test('alumno en casa: registro con lugar y equipamiento, rutina con alternativas', async () => {
  const a = client(), coach = client();
  let r = await a('POST', '/auth/register', { name: 'Caro', email: 'caro@test.com', password: 'secreta123', goal: 'salud',
    training_place: 'casa', equipment: ['mancuernas', 'banda', 'inventado'] });
  assert.equal(r.status, 201);
  const me = (await a('GET', '/me')).body.user;
  assert.equal(me.training_place, 'casa');
  assert.deepEqual(me.equipment, ['mancuernas', 'banda'], 'descarta valores desconocidos');

  // Editar el perfil sin mandar el lugar no lo borra
  await a('PUT', '/me', { name: 'Carolina' });
  assert.equal((await a('GET', '/me')).body.user.training_place, 'casa');

  await coach('POST', '/auth/login', { email: 'coach@fyglab.app', password: 'coach1234' });
  const plan = (await a('GET', '/plans')).body[0];
  await coach('POST', `/students/${me.id}/grant`, { plan_id: plan.id });
  const det = (await coach('GET', `/students/${me.id}`)).body;
  assert.deepEqual(det.equipment, ['mancuernas', 'banda']);

  const full = db.prepare(`SELECT id FROM routines WHERE name='Full Body Inicial'`).get().id;
  await coach('POST', `/routines/${full}/assign`, { student_id: me.id });
  const [routine] = (await a('GET', '/routines')).body;
  const hip = routine.days.flatMap((d) => d.exercises).find((e) => e.name === 'Hip thrust');
  assert.equal(hip.place, 'gimnasio');
  assert.equal(hip.alternative.name, 'Puente de glúteos');
  assert.equal(hip.video_file, undefined, 'no expone archivos');

  // Validaciones al guardar un ejercicio
  assert.equal((await coach('POST', '/exercises', { name: 'X', video_url: 'javascript:alert(1)' })).status, 400);
  r = await coach('POST', '/exercises', { name: 'Remo invertido', place: 'nada', home_alternative_id: 999999 });
  const row = db.prepare('SELECT * FROM exercises WHERE id=?').get(r.body.id);
  assert.equal(row.place, 'ambos'); assert.equal(row.home_alternative_id, null);
});

test('videos de técnica: subida, reproducción parcial y permisos', async () => {
  const coach = client(), sub = client(), free = client();
  await coach('POST', '/auth/login', { email: 'coach@fyglab.app', password: 'coach1234' });
  await free('POST', '/auth/register', { name: 'Sin plan', email: 'free@test.com', password: 'secreta123' });
  await sub('POST', '/auth/register', { name: 'Con plan', email: 'sub@test.com', password: 'secreta123' });
  const subId = db.prepare(`SELECT id FROM users WHERE email='sub@test.com'`).get().id;
  await coach('POST', `/students/${subId}/grant`, { plan_id: (await sub('GET', '/plans')).body[0].id });

  const id = exId('Sentadilla goblet');
  assert.equal((await sub('POST', `/exercises/${id}/video`, MP4, { 'Content-Type': 'video/mp4' })).status, 403, 'solo el coach sube');
  assert.equal((await coach('POST', `/exercises/${id}/video`, Buffer.from('no es un video para nada'), { 'Content-Type': 'video/mp4' })).status, 400);
  assert.equal((await coach('POST', `/exercises/${id}/video`, MP4, { 'Content-Type': 'video/mp4' })).status, 201);

  const list = (await sub('GET', '/exercises')).body;
  assert.equal(list.find((e) => e.id === id).has_video, 1);

  const full = await sub('GET', `/exercises/${id}/video`);
  assert.equal(full.status, 200); assert.ok(full.body.equals(MP4));
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  const part = await sub('GET', `/exercises/${id}/video`, null, { Range: 'bytes=0-99' });
  assert.equal(part.status, 206, 'responde por partes (necesario en iPhone)');
  assert.equal(part.body.length, 100);
  assert.equal((await free('GET', `/exercises/${id}/video`)).status, 402, 'sin suscripción no lo ve');

  // Reemplazar borra el archivo anterior; quitarlo deja la carpeta vacía
  await coach('POST', `/exercises/${id}/video`, MP4, { 'Content-Type': 'video/mp4' });
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).filter((f) => f.startsWith('video-')).length, 1);
  assert.equal((await coach('DELETE', `/exercises/${id}/video`)).status, 200);
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).filter((f) => f.startsWith('video-')).length, 0);
  assert.equal((await sub('GET', `/exercises/${id}/video`)).status, 404);
});
