import type { SubtaskChange } from '../dtos/input/cardInputDto';

export function subtaskChange(cardId: string, change: SubtaskChange) {
  if (change.action === 'add') {
    return {
      filter: { _id: cardId, 'subtasks.id': { $ne: change.id } },
      update: { $push: { subtasks: { id: change.id, title: change.title, completed: false } } },
    };
  }
  if (change.action === 'toggle') {
    return {
      filter: { _id: cardId, 'subtasks.id': change.id },
      update: { $set: { 'subtasks.$.completed': change.completed } },
    };
  }
  return {
    filter: { _id: cardId },
    update: { $pull: { subtasks: { id: change.id } } },
  };
}
