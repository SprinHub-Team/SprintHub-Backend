// Opt-in: uses a newly created, isolated database and removes only that database.
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import { configureSockets } from '../src/sockets/socket';
import { services } from '../src/dependencies/serviceDependency';
import { UserModel } from '../src/models/User';
import { GroupModel } from '../src/models/Group';
import { BoardModel } from '../src/models/Board';
import { ColumnModel } from '../src/models/Column';
import { CardModel } from '../src/models/Card';
import { SprintModel } from '../src/models/Sprint';
import { CardPBModel } from '../src/models/CardPB';

async function main() {
  if (process.env.SPRINTHUB_INTEGRATION !== '1') throw new Error('Set SPRINTHUB_INTEGRATION=1 to run the isolated integration test');
  const databaseName = `sprinthub_codex_test_${Date.now()}`;
  const server = createServer(app);
  const io = configureSockets(server);
  try {
    await mongoose.connect(process.env.MONGODB_URI!, { dbName: databaseName, serverSelectionTimeoutMS: 10000 });
    await Promise.all([CardModel.init(), SprintModel.init()]);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    const [user, outsider, collaborator] = await UserModel.create([
      { name: 'QA Admin', email: 'qa-admin@example.test', document: 'qa-admin', passwordHash: 'test-only' },
      { name: 'QA Outside', email: 'qa-outside@example.test', document: 'qa-outside', passwordHash: 'test-only' },
      { name: 'QA Collaborator', email: 'qa-collab@example.test', document: 'qa-collab', passwordHash: 'test-only' },
    ]);
    const group = await GroupModel.create({ name: 'QA planning', members: [{ user: user._id, role: 'admin' }, { user: collaborator._id, role: 'collaborator' }] });
    const board = await BoardModel.create({ title: 'QA board', groupId: group._id });
    const [todo] = await ColumnModel.create([{ name: 'Por hacer', boardId: board._id }, { name: 'Hecho', boardId: board._id }]);
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!);
    const outsideToken = jwt.sign({ userId: outsider.id }, process.env.JWT_SECRET!);
    const collaboratorToken = jwt.sign({ userId: collaborator.id }, process.env.JWT_SECRET!);
    async function request(path: string, method = 'GET', body?: unknown, auth = token, expected = 200) {
      const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await response.text();
      assert.equal(response.status, expected, `${method} ${path}: ${text}`);
      return text ? JSON.parse(text) : null;
    }
    const storedFiles = new Set<string>();
    services.supabase.upload = async ({ fileName }) => {
      const path = 'CardsFiles/integration-test.pdf';
      storedFiles.add(path);
      return { path, fileName, url: 'https://example.test/integration-test.pdf' };
    };
    services.supabase.deleteMany = async paths => { for (const path of paths) storedFiles.delete(path); };

    const legacyAvatar = 'https://example.test/qa-avatar.png';
    await UserModel.collection.updateOne({ _id: user._id }, { $unset: { document: '' }, $set: { profilePicture: legacyAvatar } });
    const profile = await request('/users/me');
    assert.equal(profile.document, '');
    assert.equal(profile.profilePicture, legacyAvatar);
    const updatedProfile = await request(`/users/${user.id}`, 'PUT', { name: 'QA Admin actualizado' });
    assert.equal(updatedProfile.name, 'QA Admin actualizado');
    assert.equal(updatedProfile.document, '');
    assert.equal(updatedProfile.profilePicture, legacyAvatar);
    await GroupModel.collection.updateOne({ _id: group._id }, { $unset: { projectType: '' } });
    const groups = await request('/groups');
    assert.equal(groups.data[0].members.find((member: { id: string }) => member.id === user.id).profilePicture, legacyAvatar);
    assert.equal(groups.data[0].projectType, 'software', 'los grupos existentes conservan su Product Backlog');

    await request('/groups', 'POST', { name: 'Tipo requerido' }, token, 400);
    const general = await request('/groups', 'POST', { name: 'Grupo general QA', projectType: 'general' }, token, 201);
    assert.equal(general.data.projectType, 'general');
    assert.equal((await request(`/groups/${general.data.id}`)).data.projectType, 'general');
    await request(`/cardPB/group/${general.data.id}/planning`, 'GET', undefined, token, 403);
    await request('/cardPB', 'POST', { groupId: general.data.id, title: 'Tarjeta PB deshabilitada' }, token, 403);
    await request('/sprints', 'POST', {
      groupId: general.data.id, name: 'Sprint deshabilitado', startDate: '2020-01-01', endDate: '2020-01-31',
    }, token, 403);
    const generalBoard = await request('/boards', 'POST', {
      groupId: general.data.id, title: 'Tablero general', startDate: '2020-01-01', endDate: '2020-01-31',
    }, token, 201);
    await request(`/reports/boards/${generalBoard.data.id}/statistics`);

    const groupForm = new FormData();
    groupForm.set('name', 'Grupo de desarrollo QA');
    groupForm.set('projectType', 'software');
    const softwareResponse = await fetch(base + '/groups', {
      method: 'POST', body: groupForm, headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(softwareResponse.status, 201);
    const software = await softwareResponse.json();
    assert.equal(software.data.projectType, 'software');
    await request(`/cardPB/group/${software.data.id}/planning`);
    const scrumTitles = ['Backlog', 'Seleccionado para Desarrollo', 'En progreso', 'Listo'];
    const createdBoard = await request('/boards', 'POST', { groupId: group.id, title: 'QA Scrum', templateId: 'scrum', startDate: '2020-01-01', endDate: '2020-01-31' }, token, 201);
    assert.deepEqual(createdBoard.data.columns.map((column: { name: string }) => column.name), scrumTitles);
    const savedBoard = await services.board.findBoardById(createdBoard.data.id, user.id);
    assert.deepEqual(savedBoard.columns.map(column => column.name), scrumTitles);
    const historicalBoard = await BoardModel.create({ title: 'QA Scrum antiguo', groupId: group._id });
    for (const name of [...scrumTitles].reverse()) await ColumnModel.create({ name, boardId: historicalBoard._id });
    const historicalDetails = await services.board.findBoardById(historicalBoard.id, user.id);
    assert.deepEqual(historicalDetails.columns.map(column => column.name), scrumTitles);
    await request(`/reports/groups/${group.id}/statistics`, 'GET', undefined, outsideToken, 403);
    await request(`/reports/groups/${group.id}/completed`, 'GET', undefined, outsideToken, 403);
    await request(`/reports/boards/${createdBoard.data.id}/statistics`, 'GET', undefined, outsideToken, 403);
    const generated = await services.card.create({
      title: 'Tarjeta de otro tablero', description: '', columnId: createdBoard.data.columns[0].id, priority: 'media',
    }, collaborator.id);
    assert.equal(generated.card.startDate, createdBoard.data.startDate);
    assert.equal(generated.card.dueDate, createdBoard.data.endDate);
    const otherBoardStats = await request(`/reports/boards/${createdBoard.data.id}/statistics`, 'GET', undefined, collaboratorToken);
    assert.deepEqual(otherBoardStats.data.totals, { created: 1, completed: 0, pending: 1, overdue: 1 });
    const issue = await request('/cardPB', 'POST', { groupId: group.id, title: 'Historia QA', description: 'Criterio original', issueType: 'error', priority: 'alta', storyPoints: 8, assignedTo: user.id, dueDate: '2020-01-01' }, token, 201);
    await request(`/cardPB/${issue.id}`, 'PATCH', { title: 'Historia editada QA' });
    await request(`/cardPB/group/${group.id}/planning`, 'GET', undefined, outsideToken, 403);
    const emptyBoard = await BoardModel.create({ title: 'Tablero sin columnas', groupId: group._id });
    const planning = await request(`/cardPB/group/${group.id}/planning`);
    assert.ok(planning.boards.some((item: { id: string }) => item.id === emptyBoard.id));
    assert.ok(planning.boards.some((item: { id: string }) => item.id === createdBoard.data.id));
    assert.ok(!planning.boards.some((item: { id: string }) => item.id === generalBoard.data.id));
    assert.deepEqual(planning.destinations.filter((column: { boardId: string }) =>
      column.boardId === createdBoard.data.id).map((column: { name: string }) => column.name), scrumTitles);
    assert.equal(planning.cards[0].priority, 'alta');
    assert.equal(planning.cards[0].dueDate, null);
    assert.equal('storyPoints' in planning.cards[0], false);
    const sprint = await request('/sprints', 'POST', { groupId: group.id, name: 'Sprint QA', startDate: '2020-11-13', endDate: '2020-11-27' }, token, 201);
    const move = await request(`/sprints/cards/${issue.id}/move`, 'PUT', { sprintId: sprint.id });
    assert.equal(move.startDate, sprint.startDate);
    assert.equal(move.dueDate, sprint.endDate);
    const direct = await request('/cardPB', 'POST', { groupId: group.id, sprintId: sprint.id, title: 'Directa al sprint' }, collaboratorToken, 201);
    assert.equal(direct.dueDate, sprint.endDate);
    await request(`/cardPB/${direct.id}`, 'DELETE', undefined, collaboratorToken, 403);
    await request(`/cardPB/${direct.id}`, 'DELETE');
    await request(`/sprints/${sprint.id}/status`, 'PATCH', { status: 'activo', templateId: 'missing' }, token, 404);
    const started = await request(`/sprints/${sprint.id}/status`, 'PATCH', { status: 'activo', templateId: 'bug_tracking' }, collaboratorToken);
    const reloadedPlanning = await request(`/cardPB/group/${group.id}/planning`);
    const reloadedSprint = reloadedPlanning.sprints.find((item: { id: string }) => item.id === sprint.id);
    assert.equal(reloadedSprint?.status, 'activo');
    assert.equal(reloadedSprint?.boardId, started.boardId);
    const imported = await services.board.findBoardById(started.boardId, user.id);
    const [initial, , , , finished] = imported.columns;
    assert.deepEqual(imported.columns.map(column => column.name), ['Reportado', 'En revisión', 'En progreso', 'En pruebas', 'Resuelto']);
    assert.equal(imported.startDate, sprint.startDate);
    assert.equal(imported.endDate, sprint.endDate);
    await request(`/sprints/cards/${issue.id}/export`, 'POST', { columnId: initial.id });
    await request(`/sprints/cards/${issue.id}/export`, 'POST', { columnId: todo.id }, token, 409);
    assert.equal(await CardModel.countDocuments({ sourceBacklogId: issue.id }), 1, 'linking must not duplicate cards');
    const card = await CardModel.findOne({ sourceBacklogId: issue.id }); assert.ok(card);
    assert.equal(card.dueDate?.toISOString(), imported.endDate);
    assert.equal(card.startDate?.toISOString(), imported.startDate);
    await request(`/cardPB/${issue.id}`, 'PATCH', {
      subtask: { action: 'add', id: '2f5dc485-0a56-4d18-a725-f667ab71ea49', title: 'Verificar en PB' },
    }, collaboratorToken);
    assert.ok((await CardModel.findById(card.id))?.subtasks?.some(task => task.title === 'Verificar en PB'));
    const file = new FormData();
    file.set('file', new Blob(['%PDF-1.7\n'], { type: 'application/pdf' }), 'test.pdf');
    const uploaded = await fetch(base + `/cardPB/${issue.id}/files`, {
      method: 'POST', body: file, headers: { Authorization: `Bearer ${collaboratorToken}` },
    });
    assert.equal(uploaded.status, 201);
    const fileCard = await uploaded.json();
    const filePath = fileCard.files[0].path;
    assert.equal((await CardModel.findById(card.id))?.files?.[0].path, filePath);
    assert.equal(storedFiles.has(filePath), true);
    await services.card.removeFile({ cardId: card.id, filePath }, collaborator.id);
    assert.equal((await CardPBModel.findById(issue.id))?.files?.length, 0);
    assert.equal(storedFiles.has(filePath), false);
    await services.card.update({ cardId: card.id, columnId: initial.id, subtask: { action: 'add', id: '16fbac08-c906-4fa0-9648-48b6be9cf8e8', title: 'Verificar QA' } }, user.id);
    const toggled = await services.card.update({ cardId: card.id, columnId: initial.id, subtask: { action: 'toggle', id: '16fbac08-c906-4fa0-9648-48b6be9cf8e8', completed: true } }, user.id);
    assert.equal(toggled.card.subtasks.find(task => task.title === 'Verificar QA')?.completed, true);
    assert.equal(toggled.card.status, 'pendiente', 'checklist completion must not close the parent');
    await services.card.update({ cardId: card.id, columnId: initial.id, status: 'completada' }, user.id);
    let { data: stats } = await request(`/reports/boards/${started.boardId}/statistics`);
    assert.deepEqual(stats.totals, { created: 1, completed: 1, pending: 0, overdue: 0 });
    assert.equal(stats.completed[0].id, card.id);
    assert.ok(stats.completed[0].completedAt);
    await services.card.update({ cardId: card.id, columnId: finished.id }, user.id);
    assert.equal(stats.totals.created, 1); assert.equal(stats.totals.completed, 1); assert.equal(stats.totals.overdue, 0);
    assert.equal(stats.users[0].completed, 1);
    const second = await request('/cardPB', 'POST', { groupId: group.id, title: 'Pendiente QA', assignedTo: user.id, dueDate: '2020-01-01' }, token, 201);
    await request(`/sprints/cards/${second.id}/move`, 'PUT', { sprintId: sprint.id });
    await request(`/sprints/${sprint.id}/status`, 'PATCH', { status: 'completado' });
    assert.equal((await CardPBModel.findById(second.id))?.sprintId, null);
    assert.equal((await CardPBModel.findById(second.id))?.dueDate, undefined);
    assert.equal((await CardPBModel.findById(issue.id))?.sprintId?.toString(), sprint.id);
    await request('/cardPB/reorder', 'POST', { groupId: group.id, sprintId: null, ids: [second.id] }, token, 204);
    ({ data: stats } = await request(`/reports/boards/${started.boardId}/statistics`));
    assert.deepEqual(stats.totals, { created: 1, completed: 1, pending: 0, overdue: 0 });
    await request(`/sprints/cards/${second.id}/export`, 'POST', { columnId: initial.id });
    ({ data: stats } = await request(`/reports/boards/${started.boardId}/statistics`));
    assert.deepEqual(stats.totals, { created: 2, completed: 1, pending: 1, overdue: 1 });
    await request(`/cardPB/${second.id}`, 'PATCH', { assignedTo: null });
    ({ data: stats } = await request(`/reports/boards/${started.boardId}/statistics`));
    assert.equal(stats.unassigned.created, 1);
    assert.equal(stats.totals.overdue, 1);
    const completed = await request(`/reports/groups/${group.id}/completed`);
    assert.deepEqual(completed.data.map((activity: { id: string }) => activity.id), [card.id]);
    const personal = await request(`/reports/users/${user.id}`);
    assert.equal(personal.data.completed, 1);
    await request(`/reports/users/${user.id}`, 'GET', undefined, outsideToken, 403);
    const details = await services.board.findBoardById(started.boardId, user.id);
    assert.equal(details.columns.flatMap(c => c.cards).find(c => c.id === card.id)?.subtasks.find(task => task.title === 'Verificar QA')?.completed, true);
    await request(`/sprints/${sprint.id}`, 'DELETE', undefined, outsideToken, 403);
    await request(`/sprints/${sprint.id}`, 'DELETE', undefined, token, 204);
    assert.equal(await SprintModel.findById(sprint.id), null);
    assert.equal((await CardPBModel.findById(issue.id))?.sprintId, null);
    assert.equal((await CardPBModel.findById(issue.id))?.status, 'completada');
    assert.equal(await CardModel.countDocuments({ sourceBacklogId: issue.id }), 1);
    const existingBoardSprint = await request('/sprints', 'POST', {
      groupId: group.id, name: 'Sprint en tablero existente', startDate: '2020-01-01', endDate: '2020-01-31',
    }, collaboratorToken, 201);
    const existingBoardIssue = await request('/cardPB', 'POST', {
      groupId: group.id, sprintId: existingBoardSprint.id, title: 'Tarjeta para el tablero existente',
    }, collaboratorToken, 201);
    await request(`/sprints/${existingBoardSprint.id}/status`, 'PATCH', {
      status: 'activo', columnId: generalBoard.data.columns[0].id,
    }, collaboratorToken, 400);
    const boardCount = await BoardModel.countDocuments({ groupId: group._id });
    const activeExisting = await request(`/sprints/${existingBoardSprint.id}/status`, 'PATCH', {
      status: 'activo', columnId: todo.id,
    }, collaboratorToken);
    assert.equal(activeExisting.status, 'activo');
    assert.equal(activeExisting.boardId, board.id);
    assert.equal((await CardModel.findOne({ sourceBacklogId: existingBoardIssue.id }))?.columnId.toString(), todo.id);
    assert.equal(await BoardModel.countDocuments({ groupId: group._id }), boardCount);
    const savedActive = (await request(`/sprints/group/${group.id}`)).find((item: { id: string }) => item.id === existingBoardSprint.id);
    assert.equal(savedActive.status, 'activo');
    assert.equal(savedActive.boardId, board.id);
    console.log('PASS: isolated MongoDB + authenticated HTTP integration (legacy profile, template order, planning, sprint deletion, links, checklist, reports, permissions)');
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('sprinthub_codex_test_')) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    io.close(); server.close();
  }
}
main().then(() => process.exit(0)).catch(error => { console.error(error instanceof Error ? error.message : 'Integration failed'); process.exit(1); });
