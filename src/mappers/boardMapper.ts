import { BoardDetailsResponse, BoardResponse, BoardWhitDetails } from "../dtos/response/boardResponseDto";
import { IBoard } from "../models/Board";
import { ColumnMapper } from "./columnMapper";
import { orderBoardColumns } from '../utils/templates';

export class BoardMapper {

  public static toResponse(board: IBoard): BoardResponse {
    return {
      id: board._id.toString(),
      title: board.title,
      description: board.description || '',
      groupId: board.groupId.toString(),
      startDate: board.startDate?.toISOString() ?? null,
      endDate: board.endDate?.toISOString() ?? null,
    };
  }


  public static toDetailsResponse(board: BoardWhitDetails): BoardDetailsResponse {
    return {
    ...BoardMapper.toResponse(board),
    columns: orderBoardColumns(board.columns ?? []).map(column => ColumnMapper.toDetailsResponse(column))
    };
  }
  
}
