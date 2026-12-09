import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KAIA_SUB_TABS,
  resolveErpClientCodeForProject,
  resolveKaiaProjectIdForClient,
} from './kaiaHelpers';

test('KAIA_SUB_TABS consolida la navegación en 5 pestañas sin duplicidades', () => {
  const ids = KAIA_SUB_TABS.map((t) => t.id);
  assert.deepEqual(ids, ['inicio', 'mapa', 'presupuestos', 'clientes', 'herramientas']);
});

test('resolveErpClientCodeForProject prioriza kaia_project_id y normaliza tildes y espacios', () => {
  const clients = [
    { codcliente: 'CLI001', nombre: 'Clínica Dental Sonrisa', kaia_project_id: 'proj_1' },
    { codcliente: 'CLI002', nombre: 'Panadería El Horno SL', kaia_project_id: '' },
  ];

  assert.equal(
    resolveErpClientCodeForProject(clients, { id: 'proj_1', nombre: 'Otro nombre' }),
    'CLI001'
  );
  assert.equal(
    resolveErpClientCodeForProject(clients, { id: 'proj_x', nombre: 'panaderia   el horno sl' }),
    'CLI002'
  );
  assert.equal(
    resolveErpClientCodeForProject(clients, { id: 'proj_x', nombre: 'No Existe SA' }),
    null
  );
});

test('resolveKaiaProjectIdForClient resuelve proyecto por ID o nombre normalizado', () => {
  const projects = [
    { id: 'proj_a', nombre: 'Restaurante La Brasa' },
    { id: 'proj_b', nombre: 'Óptica Visión Clara' },
  ];

  assert.equal(
    resolveKaiaProjectIdForClient(projects, { kaia_project_id: 'proj_b', nombre: 'Cualquiera' }),
    'proj_b'
  );
  assert.equal(
    resolveKaiaProjectIdForClient(projects, { nombre: 'Optica Vision Clara' }),
    'proj_b'
  );
  assert.equal(
    resolveKaiaProjectIdForClient(projects, { nombre: 'La Brasa' }),
    'proj_a'
  );
  assert.equal(
    resolveKaiaProjectIdForClient(projects, { nombre: 'Cliente Desconocido' }),
    null
  );
});
