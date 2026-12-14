// Completa el catálogo de ejercicios: lugar (casa/gimnasio), alternativas para casa, claves de técnica
// y errores comunes, y una rutina para entrenar en casa. Es idempotente: solo completa lo que falta,
// así que también actualiza bases creadas con versiones anteriores sin pisar lo que cargó el entrenador.
const { db, tx } = require('./db');

const NEW_EXERCISES = [
  ['Peso muerto rumano con mancuernas', 'Isquiotibiales', 'Mancuernas', 'Principiante', 'Mancuernas delante de los muslos, rodillas apenas flexionadas. Llevá la cadera atrás bajando las mancuernas pegadas a las piernas y volvé apretando glúteos.'],
  ['Puente de glúteos', 'Glúteos', 'Peso corporal', 'Principiante', 'Acostado boca arriba, rodillas flexionadas y pies apoyados. Subí la cadera hasta alinear rodillas, cadera y hombros, y bajá controlado.'],
  ['Remo con banda elástica', 'Espalda', 'Banda elástica', 'Principiante', 'Enganchá la banda a la altura del pecho (en una puerta o columna). Tirá llevando los codos atrás y juntando los omóplatos.'],
  ['Sentadilla búlgara', 'Piernas', 'Mancuernas', 'Intermedio', 'Empeine del pie de atrás apoyado en una silla o banco. Bajá con la pierna de adelante hasta que el muslo quede paralelo al piso.'],
];

// Ejercicio de gimnasio → alternativa equivalente para hacer en casa
const HOME_ALTERNATIVES = {
  'Sentadilla con barra': 'Sentadilla goblet',
  'Peso muerto rumano': 'Peso muerto rumano con mancuernas',
  'Hip thrust': 'Puente de glúteos',
  'Press de banca': 'Flexiones de brazos',
  'Dominadas': 'Remo con banda elástica',
  'Jalón al pecho': 'Remo con banda elástica',
};

// [claves de técnica, errores comunes]
const TECHNIQUE = {
  'Sentadilla con barra': ['Barra apoyada sobre los trapecios, no en el cuello.\nRodillas en la dirección de las puntas de los pies.\nPeso repartido en todo el pie.', 'Despegar los talones.\nRodillas que se van hacia adentro al subir.\nRedondear la espalda baja al llegar abajo.'],
  'Sentadilla goblet': ['Mancuerna pegada al pecho, codos hacia abajo.\nBajá entre las rodillas con el pecho alto.', 'Inclinar el torso hacia adelante.\nBajar sin control y "rebotar".'],
  'Peso muerto rumano': ['El movimiento sale de la cadera hacia atrás, no de doblar la espalda.\nBarra siempre pegada a las piernas.\nBajá hasta sentir tensión atrás del muslo.', 'Redondear la espalda.\nFlexionar mucho las rodillas (se vuelve una sentadilla).\nAlejar la barra del cuerpo.'],
  'Peso muerto rumano con mancuernas': ['Cadera hacia atrás, espalda neutra.\nMancuernas rozando las piernas.', 'Redondear la espalda.\nMirar hacia arriba forzando el cuello.'],
  'Estocadas': ['Torso erguido, paso amplio.\nLa rodilla de atrás casi toca el piso.', 'Rodilla de adelante que se va hacia adentro.\nPaso demasiado corto que carga la rodilla.'],
  'Hip thrust': ['Borde del banco a la altura de los omóplatos.\nMentón hacia el pecho al subir.\nApretá glúteos 1 segundo arriba.', 'Arquear la zona lumbar en vez de extender la cadera.\nEmpujar con las puntas de los pies.'],
  'Puente de glúteos': ['Empujá con los talones.\nApretá glúteos arriba sin arquear la espalda.', 'Subir arqueando la zona lumbar.\nSeparar demasiado los pies del cuerpo.'],
  'Press de banca': ['Omóplatos juntos y hacia abajo durante todo el movimiento.\nBarra a la altura del pecho medio.\nPies firmes en el piso.', 'Abrir los codos a 90° (carga el hombro).\nRebotar la barra en el pecho.\nLevantar la cola del banco.'],
  'Flexiones de brazos': ['Manos apenas más abiertas que los hombros.\nCuerpo en bloque de cabeza a talones.\nCodos a unos 45° del cuerpo.', 'Dejar caer la cadera.\nNo bajar el pecho lo suficiente.\nAdelantar la cabeza.'],
  'Remo con mancuerna': ['Espalda paralela al piso.\nTirá con el codo hacia la cadera.', 'Girar el torso para subir más peso.\nTirar solo con el brazo.'],
  'Remo con banda elástica': ['Juntá los omóplatos al final.\nVolvé despacio resistiendo la banda.', 'Encoger los hombros hacia las orejas.\nSoltar la banda de golpe.'],
  'Dominadas': ['Arrancá con los brazos extendidos.\nLlevá el pecho hacia la barra.\nBajá controlado.', 'Balancearse para subir.\nHacer medio recorrido.'],
  'Jalón al pecho': ['Pecho alto, llevá la barra a la parte alta del pecho.\nCodos hacia abajo y atrás.', 'Tirar la barra detrás de la nuca.\nTirarse hacia atrás para mover más peso.'],
  'Press militar': ['Abdomen y glúteos apretados.\nMancuernas a la altura de las orejas al bajar.', 'Arquear la zona lumbar.\nBajar muy poco.'],
  'Elevaciones laterales': ['Subí hasta la altura de los hombros.\nCodos apenas flexionados, guiando el movimiento.', 'Usar impulso con el cuerpo.\nSubir más arriba de los hombros encogiendo trapecios.'],
  'Curl de bíceps': ['Codos fijos al costado del cuerpo.\nBajá despacio, en 2 o 3 segundos.', 'Balancear el torso.\nAdelantar los codos al subir.'],
  'Fondos en banco': ['Espalda cerca del banco.\nCodos hacia atrás, no hacia los costados.', 'Bajar demasiado (molestia de hombro).\nAlejar la cadera del banco.'],
  'Plancha': ['Codos debajo de los hombros.\nApretá abdomen y glúteos.\nRespirá normal.', 'Cadera caída o muy alta.\nContener la respiración.'],
  'Mountain climbers': ['Manos debajo de los hombros.\nCadera a la altura de los hombros.', 'Subir la cola.\nApoyar todo el peso en los brazos sin activar el abdomen.'],
  'Burpees': ['Aterrizá suave en cada salto.\nMantené la espalda recta en la plancha.', 'Dejar caer la cadera en la plancha.\nIr tan rápido que se pierde la técnica.'],
  'Sentadilla búlgara': ['La mayor parte del peso en la pierna de adelante.\nTorso apenas inclinado hacia adelante.', 'Pie de adelante demasiado cerca del banco.\nRodilla que se va hacia adentro.'],
  'Trote / caminata rápida': ['Ritmo en el que puedas hablar con frases cortas.\nPasos cortos y relajados.', 'Arrancar demasiado rápido.\nSaltear la entrada en calor.'],
};

// Lugar según el elemento que necesita: barra olímpica, polea, máquinas o barra fija → gimnasio
function placeFor(equipment) {
  const e = String(equipment || '').toLowerCase();
  return /^barra$|polea|máquina|maquina|barra fija|multipower/.test(e) ? 'gimnasio' : 'ambos';
}

function upgradeCatalog() {
  tx(() => {
    const byName = db.prepare('SELECT id FROM exercises WHERE name = ?');
    const insert = db.prepare('INSERT INTO exercises (name,muscle_group,equipment,level,video_url,instructions) VALUES (?,?,?,?, \'\', ?)');
    for (const e of NEW_EXERCISES) if (!byName.get(e[0])) insert.run(...e);

    for (const ex of db.prepare('SELECT id, equipment FROM exercises WHERE place IS NULL').all()) {
      db.prepare('UPDATE exercises SET place = ? WHERE id = ?').run(placeFor(ex.equipment), ex.id);
    }
    for (const [gym, home] of Object.entries(HOME_ALTERNATIVES)) {
      const g = byName.get(gym), h = byName.get(home);
      if (g && h) db.prepare('UPDATE exercises SET home_alternative_id = ? WHERE id = ? AND home_alternative_id IS NULL').run(h.id, g.id);
    }
    for (const [name, [keys, mistakes]] of Object.entries(TECHNIQUE)) {
      db.prepare('UPDATE exercises SET key_points = COALESCE(key_points, ?), common_mistakes = COALESCE(common_mistakes, ?) WHERE name = ?').run(keys, mistakes, name);
    }

    db.prepare(`UPDATE routines SET place = 'ambos' WHERE place IS NULL`).run();

    // Rutina pensada para entrenar en casa con poco equipamiento
    if (!db.prepare(`SELECT 1 FROM routines WHERE name = 'Full Body en casa'`).get()) {
      const rid = Number(db.prepare('INSERT INTO routines (name,description,goal,level,place) VALUES (?,?,?,?,?)')
        .run('Full Body en casa', 'Tres días por semana, solo con peso corporal, un par de mancuernas y una banda elástica.', 'salud', 'Principiante', 'casa').lastInsertRowid);
      const day = db.prepare('INSERT INTO routine_days (routine_id,position,title) VALUES (?,?,?)');
      const item = db.prepare('INSERT INTO routine_exercises (routine_day_id,exercise_id,position,sets,reps,rest_seconds,notes) VALUES (?,?,?,?,?,?,?)');
      [
        ['Día A – Piernas y empuje', [['Sentadilla goblet', 3, '12-15', 60, 'Sin mancuerna: sentadilla con peso corporal, 20 reps'], ['Flexiones de brazos', 3, '8-12', 60, 'Con rodillas apoyadas si hace falta'], ['Puente de glúteos', 3, '15', 45], ['Plancha', 3, '30s', 45]]],
        ['Día B – Tirón y core', [['Remo con banda elástica', 4, '12-15', 60], ['Peso muerto rumano con mancuernas', 3, '12', 60], ['Sentadilla búlgara', 3, '8 por pierna', 60, 'Usá una silla firme contra la pared'], ['Mountain climbers', 3, '30s', 45]]],
        ['Día C – Metabólico', [['Estocadas', 3, '10 por pierna', 45], ['Burpees', 4, '8', 60], ['Fondos en banco', 3, '10', 45, 'Podés usar una silla'], ['Trote / caminata rápida', 1, '20 min', 0]]],
      ].forEach(([title, items], i) => {
        const did = Number(day.run(rid, i + 1, title).lastInsertRowid);
        items.forEach(([n, s, r, rest, note], j) => {
          const ex = byName.get(n);
          if (ex) item.run(did, ex.id, j + 1, s, r, rest, note || null);
        });
      });
    }
  });
}

module.exports = { upgradeCatalog };
