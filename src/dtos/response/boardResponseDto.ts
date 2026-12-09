import { IBoard } from "../../models/Board";
import { ColumnDetailsResponse, ColumnWithDetails } from "./columnResponseDto";

export type BoardWhitDetails = IBoard & {
columns: ColumnWithDetails[]
};

export type BoardResponse = {
  id: string;
  title: string;
  description: string;
  groupId: string;
  startDate: string | null;
  endDate: string | null;
<<<<<<< HEAD
  sprintEndDate: string | null;
};

export interface BoardDetailsResponse extends BoardResponse {
  columns: ColumnDetailsResponse[];
  sprintId: string | null;
  sprintCompleted: boolean;
=======
};

export interface BoardDetailsResponse extends BoardResponse {
  columns: ColumnDetailsResponse[]
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
}

