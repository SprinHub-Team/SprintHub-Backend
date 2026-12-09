import { BoardDetailsResponse, BoardResponse, BoardWhitDetails } from "../dtos/response/boardResponseDto";
import { IBoard } from "../models/Board";
import { ColumnMapper } from "./columnMapper";
import { orderBoardColumns } from '../utils/templates';
import type { ISprint } from '../models/Sprint';

export class BoardMapper {

  public static toResponse(board: IBoard, sprintEndDate?: Date | null): BoardResponse {
    return {
      id: board._id.toString(),
      title: board.title,
      description: board.description || '',
      groupId: board.groupId.toString(),
      startDate: board.startDate?.toISOString() ?? null,
      endDate: board.endDate?.toISOString() ?? null,
<<<<<<< HEAD
      sprintEndDate: sprintEndDate?.toISOString() ?? null,
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
    };
  }


  public static toDetailsResponse(board: BoardWhitDetails, sprint?: Pick<ISprint, '_id' | 'endDate' | 'status'> | null): BoardDetailsResponse {
    return {
<<<<<<< HEAD
    ...BoardMapper.toResponse(board, sprint?.endDate),
    sprintId: sprint?._id.toString() ?? null,
    sprintCompleted: sprint?.status === 'completado',
=======
    ...BoardMapper.toResponse(board),
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
    columns: orderBoardColumns(board.columns ?? []).map(column => ColumnMapper.toDetailsResponse(column))
    };
  }
  
}
