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
      sprintEndDate: sprintEndDate?.toISOString() ?? null,
    };
  }


  public static toDetailsResponse(board: BoardWhitDetails, sprint?: Pick<ISprint, '_id' | 'endDate' | 'status'> | null): BoardDetailsResponse {
    return {
    ...BoardMapper.toResponse(board, sprint?.endDate),
    sprintId: sprint?._id.toString() ?? null,
    sprintCompleted: sprint?.status === 'completado',
    columns: orderBoardColumns(board.columns ?? []).map(column => ColumnMapper.toDetailsResponse(column))
    };
  }
  
}
