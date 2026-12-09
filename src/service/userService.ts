import mongoose from 'mongoose';
import { disconnectUserSessions } from '../sockets/realtime';
import type { EmailAddressVerificationService } from './emailAddressVerificationService';
import type { PasswordVerificationService } from './passwordVerificationService';
import { UserRepository } from '../repository/userRepository';
import bcrypt from 'bcrypt';
import { UserMapper } from '../mappers/userMapper';
import { UserResponse } from '../dtos/response/userResponseDto';
import { UpdateUserInput } from '../dtos/input/userInputDto';
import AppError from '../errors/AppError';
import CloudinaryStorageService from './storage/cloudinaryStorageService';
import { GroupRepository } from '../repository/groupRepository';
import { CardRepository } from '../repository/cardRepository';
export class UserService {
  constructor(
    private userRepository: UserRepository,
    private groupRepository: GroupRepository,
    private cardRepository: CardRepository,
    private cloudinaryStorageService: CloudinaryStorageService,
    private readonly passwords: PasswordVerificationService,
    private readonly emailAddresses: EmailAddressVerificationService
  ) {}

  async getUserById(id: string): Promise<UserResponse> {

    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new AppError('El usuario buscado no existe.', 404);
    }

    return UserMapper.toResponse(user);
  }

  async requestNewEmailCode(userId: string, email: string, requestId: string, code: string) {
    const current = await this.userRepository.findById(userId);
    if (!current) throw new AppError('Usuario no encontrado', 404);
    if (email === current.email) throw new AppError('Ingresa un correo distinto al actual.', 400);
    await this.passwords.check(current, 'profile', requestId, code);
    return this.emailAddresses.request(email, userId);
  }

  async updateUser(data: UpdateUserInput, userId: string): Promise<UserResponse> {
    
    const current = await this.userRepository.findById(userId);
    if (!current) throw new AppError('Usuario no encontrado para actualizar', 404);
    const nextEmail = data.email && data.email !== current.email ? data.email : undefined;
    const proof = data.password || nextEmail
      ? await this.passwords.check(current, 'profile', data.requestId, data.code) : null;
    const emailProof = nextEmail ? await this.emailAddresses.check(nextEmail, data.emailRequestId, data.emailCode, userId) : null;
    if (nextEmail && await this.userRepository.findByEmail(nextEmail)) {
      throw new AppError('El correo electrónico ya está registrado.', 409);
    }
    const passwordHash = data.password ? await bcrypt.hash(data.password, 10) : undefined;
    const profilePicture = data.profilePicture
      ? await this.cloudinaryStorageService.upload({ ...data.profilePicture, path: 'UserImage' }) : undefined;
    const updatePayload = {
      name: data.name, email: nextEmail, document: data.document, passwordHash, profilePicture,
    };

    let user;
    try {
      if (proof && emailProof) {
        user = await mongoose.connection.transaction(async session => {
          await this.emailAddresses.consume(emailProof, session);
          return this.passwords.apply(proof, updatePayload, session);
        });
        disconnectUserSessions(userId);
      } else {
        user = proof ? await this.passwords.apply(proof, updatePayload)
          : await this.userRepository.update(userId, updatePayload);
      }
      if (!user) throw new AppError('Usuario no encontrado para actualizar', 404);
    } catch (error) {
      if (profilePicture) await this.cloudinaryStorageService.delete(profilePicture.path).catch(console.error);
      if ((error as { code?: number })?.code === 11000) {
        throw new AppError('El correo o documento ya está registrado.', 409);
      }
      throw error;
    }

    if (profilePicture && current.profilePicture?.path) {
      await this.cloudinaryStorageService.delete(current.profilePicture.path).catch(console.error);
    }
    return UserMapper.toResponse(user);
  }

  async deleteUser(userId: string) {
    
    const currentUser = await this.userRepository.findById(userId);
    if (!currentUser) {
      throw new AppError('Usuario no encontrado para eliminar', 404);
    }

    const deletedUser = await this.userRepository.delete(userId);
    if (!deletedUser) {
      throw new AppError('El usuario no se pudo eliminar', 404);
    }

    if (currentUser.profilePicture?.path) {
      await this.cloudinaryStorageService.delete(currentUser.profilePicture?.path);
    } 

    await this.groupRepository.removeMemberFromAllGroups(currentUser._id.toString());

    await this.cardRepository.unassignUserFromAllCards(currentUser._id.toString());

    return UserMapper.toResponse(currentUser);
    
  }

}
