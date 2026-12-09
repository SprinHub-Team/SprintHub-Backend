import mongoose, { Schema, InferSchemaType } from 'mongoose';
import { BoardModel } from './Board';
import { CardPBModel } from './CardPB';
import { SprintModel } from './Sprint';

export const GROUP_PROJECT_TYPES = ['software', 'general'] as const;

const GroupInvitationSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  email: { type: String, required: true },
  role: { type: String, enum: ['admin', 'collaborator'], required: true },
  invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  secretHash: { type: String, required: true },
  status: { type: Boolean, default: false, required: true },
  expiresAt: { type: Date, required: true },
  resolvedAt: { type: Date },
});

const GroupSchema = new Schema(
  {
    name: { type: String, required: true },
    description: { type: String },
    projectType: { type: String, enum: GROUP_PROJECT_TYPES, default: 'software', required: true },
    githubRepository: { type: String },
    invitations: { type: [GroupInvitationSchema], default: [] },
    profilePicture: {
      path:{ type: String },
      fileName: { type: String },
      url: { type: String },
    },
    members: [
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ['admin', 'collaborator'], default: 'collaborator', required: true },
      },
    ],
  },
  { timestamps: true, versionKey: false }
);

GroupSchema.pre('findOneAndDelete', async function() {
  
  const groupId = this.getQuery()._id;
  await Promise.all([CardPBModel.deleteMany({ groupId }), SprintModel.deleteMany({ groupId })]);
  const boards = await BoardModel.find({groupId}).select('_id');

  for(const board of boards){
    await BoardModel.findByIdAndDelete(board._id);
  }

});

export type IGroup = Omit<InferSchemaType<typeof GroupSchema>, 'members' | 'invitations'> & {
  _id: mongoose.Types.ObjectId;
  members: {
    user: mongoose.Types.ObjectId;
    role: 'admin' | 'collaborator';
  }[];
  invitations: GroupInvitation[];
  createdAt: Date;
  updatedAt: Date;
};

export type IGroupMember = IGroup['members'][number];
export type GroupInvitation = InferSchemaType<typeof GroupInvitationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const GroupModel = mongoose.model<IGroup>('Group', GroupSchema);
