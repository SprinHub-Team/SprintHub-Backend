import { requestLimit } from '../middlewares/requestLimit';
import { Router } from 'express';
import { controllers } from '../dependencies/controllerDependency'; 
import { requireAuth } from '../middlewares/authMiddleware';
import { uploadToCloudinary } from '../middlewares/uploadMiddleware';


const groupController = controllers.group;

const router = Router();

router.post('/:groupId/invitations/respond', requestLimit(30, 15 * 60_000), groupController.respondToInvitation.bind(groupController));
router.use(requireAuth);

router.post('/', uploadToCloudinary.single('file'),groupController.createGroup.bind(groupController));
router.put('/:id', uploadToCloudinary.single('file'), groupController.updateGroup.bind(groupController));
router.delete('/:id', groupController.deleteGroup.bind(groupController));
router.get('/', groupController.getMyGroups.bind(groupController));
router.get('/:id', groupController.getGroupById.bind(groupController));
router.get('/:id/github', requestLimit(30, 60_000), groupController.getGitHub.bind(groupController));
router.get('/:id/github/branches', requestLimit(30, 60_000), groupController.gitHubBranches.bind(groupController));
router.get('/:id/github/history', requestLimit(30, 60_000), groupController.gitHubHistory.bind(groupController));
router.get('/:id/github/commits/:sha', requestLimit(90, 60_000), groupController.gitHubCommit.bind(groupController));
router.put('/:id/github', requestLimit(12, 60_000), groupController.linkGitHub.bind(groupController));
router.delete('/:id/github', groupController.unlinkGitHub.bind(groupController));
router.get('/:groupId/members/candidates', requestLimit(90, 60_000), groupController.searchMemberCandidates.bind(groupController));
router.post('/:groupId/members', requestLimit(15, 15 * 60_000), groupController.inviteMember.bind(groupController));
router.put('/:id/members/:userId', groupController.updateMemberRole.bind(groupController));
router.delete('/:id/members/:userId', groupController.removeMember.bind(groupController));

export default router;
