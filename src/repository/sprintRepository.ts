import type { ClientSession } from 'mongoose';
import { SprintModel, ISprint } from '../models/Sprint';

export class SprintRepository {

    async create(data: Partial<Omit<ISprint, 'groupId'>&{groupId: string}>, session?: ClientSession): Promise<ISprint> {
        const sprint = new SprintModel(data);
        return await sprint.save({ session });
    }

    async findByGroup(groupId: string): Promise<ISprint[]> {
        return await SprintModel.find({ groupId }).sort({ createdAt: -1});
    }

    async findById(id: string, session?: ClientSession): Promise<ISprint | null > {
        return SprintModel.findById(id).session(session ?? null);
    }

    async delete(id: string, groupId: string, session: ClientSession): Promise<ISprint | null> {
        return SprintModel.findOneAndDelete({ _id: id, groupId }, { session });
    }
    
    async update(id: string, updateData: Partial<ISprint>, session: ClientSession): Promise<ISprint | null>{
        return SprintModel.findByIdAndUpdate(id, updateData, { returnDocument: 'after', session });
    }
    
}
