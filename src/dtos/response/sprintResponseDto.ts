export type SprintResponse = {
  id: string;
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  status: 'planificado' | 'activo' | 'completado';
  groupId: string;
  boardId: string | null;
  createdAt: string;
  updatedAt: string;
};