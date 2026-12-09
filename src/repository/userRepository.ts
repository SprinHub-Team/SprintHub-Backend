// Usa llaves y el nombre exacto que tienes en tu archivo User.ts
import type { ClientSession } from 'mongoose';
import { IUser, UserModel } from '../models/User';

export class UserRepository {

  async create(data: Pick<IUser, 'document' | 'email' | 'name' | 'passwordHash' | 'profilePicture'>, session?: ClientSession) {
    const newUser = await new UserModel(data).save({ session });
    return newUser.toObject();
  }

  async findByEmail(email: string) {
    return await UserModel.findOne({ email }).lean().exec();
  }

  async findCandidates(query: string, excludedIds: string[]) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return UserModel.find({
      _id: { $nin: excludedIds },
      $or: [{ name: new RegExp('(?:^|\\s)' + escaped, 'i') }, { email: new RegExp('^' + escaped, 'i') }],
    }).select('name email profilePicture').sort({ name: 1, _id: 1 }).limit(8).maxTimeMS(2500).lean();
  }

  async findAll() {
    return await UserModel.find().select('-password').lean().exec();
  }

  async findById(id: string) {
    return await UserModel.findById(id).select('-password -passwordHash').lean().exec();
  }

  async update(id: string, data: Partial<Pick<IUser, 'document' | 'email' | 'name' | 'passwordHash' | 'profilePicture'>>) {
    return await UserModel.findByIdAndUpdate(id, data, { returnDocument: 'after' })
      .select('-password -passwordHash').lean().exec();
  }

  async delete(id: string) {
    return await UserModel.findByIdAndDelete(id);
  }

  async existById(id: string) {
    const user = await UserModel.exists({ _id: id });
    return user !== null;
  }
}
