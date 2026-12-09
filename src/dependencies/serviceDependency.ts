import { repositories as r } from './repositoryDependency';
import { EmailAddressVerificationService } from '../service/emailAddressVerificationService';
import { PasswordEmailService } from '../service/passwordEmailService';
import { PasswordVerificationService } from '../service/passwordVerificationService';
import { UserService } from '../service/userService';
import { GroupService } from '../service/groupService';
import { GitHubRepositoryService } from '../service/githubRepositoryService';
import { BoardService } from '../service/boardService';
import { ColumnService } from '../service/columnService';
import { CardService } from '../service/cardService';
import { CommentService } from '../service/commentService';
import { AuthService } from '../service/authService';
import { CardPBService } from '../service/cardPbService';
import { ProjectDocumentService } from '../service/projectDocumentService';
import { SprintService } from '../service/sprintService';
import { ReportService } from '../service/reportService';
import SupabaseStorageService from '../service/storage/supabaseStorageService';
import CloudinaryStorageService from '../service/storage/cloudinaryStorageService';

const supabase = new SupabaseStorageService(); 
const cloudinary = new CloudinaryStorageService(); 

const passwordEmail = new PasswordEmailService();
const passwords = new PasswordVerificationService(r.user, passwordEmail);
const emailAddresses = new EmailAddressVerificationService(r.user, passwordEmail);

export const services = {
  passwordEmail,
  passwords,
  emailAddresses,
  supabase,
  cloudinary,
<<<<<<< HEAD
  user: new UserService(r.user,r.group, r.card,cloudinary,passwords,emailAddresses),
  group: new GroupService(r.group, r.user, r.board, cloudinary, r.cardPb, supabase),
  github: new GitHubRepositoryService(r.group),
=======
  user: new UserService(r.user,r.group, r.card,cloudinary),
  group: new GroupService(r.group, r.user, r.board, cloudinary, r.cardPb, supabase),
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
  board: new BoardService(r.board, r.group, r.column, supabase),
  column: new ColumnService(r.column, r.board, r.card, r.group, supabase),
  card: new CardService(r.card, r.column, r.user, r.group, supabase),
  comment: new CommentService(r.comment, r.card, r.user, r.group),
<<<<<<< HEAD
  auth: new AuthService(r.user,cloudinary,emailAddresses),
=======
  auth: new AuthService(r.user,cloudinary),
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
  cardPb: new CardPBService(r.cardPb, r.group, r.card, supabase),
  projectDd: new ProjectDocumentService(r.projectDd, r.group, supabase),
  sprint: new SprintService(r.sprint, r.cardPb, r.card, r.group, r.column, r.board),
  report: new ReportService(r.report, r.group)
};
