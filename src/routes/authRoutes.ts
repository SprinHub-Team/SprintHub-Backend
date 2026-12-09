import { services } from '../dependencies/serviceDependency';
import { passwordCodeSchema, passwordRecoveryConfirmSchema, passwordRecoveryRequestSchema } from '../dtos/input/authInputDto';
import { requireAuth } from '../middlewares/authMiddleware';
import { requestLimit } from '../middlewares/requestLimit';
import { Router } from 'express';
import { controllers } from '../dependencies/controllerDependency';
import { uploadToCloudinary } from '../middlewares/uploadMiddleware';

const authController = controllers.auth;

const router = Router();

router.post('/login', authController.login.bind(authController));

const codeRequests = requestLimit(10, 15 * 60_000);
const codeConfirmations = requestLimit(40, 15 * 60_000);
router.post('/register', codeConfirmations, uploadToCloudinary.single('file'), authController.register.bind(authController));
router.post('/register/code', codeRequests, async (req, res) => {
  const { email } = passwordRecoveryRequestSchema.parse(req.body);
  res.status(202).json(await services.emailAddresses.request(email));
});
router.post('/email/change/code', requireAuth, codeRequests, async (req, res) => {
  const { email, requestId, code } = passwordRecoveryRequestSchema.extend(passwordCodeSchema.shape).parse(req.body);
  res.status(202).json(await services.user.requestNewEmailCode(req.user.userId, email, requestId, code));
});
router.post('/password/change/code', requireAuth, codeRequests, async (req, res) => {
  res.status(202).json(await services.passwords.requestProfile(req.user.userId));
});
router.post('/password/recovery/code', codeRequests, async (req, res) => {
  const { email } = passwordRecoveryRequestSchema.parse(req.body);
  res.status(202).json(await services.passwords.requestRecovery(email));
});
router.post('/password/recovery/confirm', codeConfirmations, async (req, res) => {
  const { email, requestId, code, password } = passwordRecoveryConfirmSchema.parse(req.body);
  await services.passwords.recover(email, requestId, code, password);
  res.status(204).end();
});

export default router;