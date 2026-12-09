import mongoose from 'mongoose';
import type { EmailAddressVerificationService } from './emailAddressVerificationService';
import { AuthLoginResponse } from '../dtos/response/authResponseDto';
import { LoginInput, RegisterInput } from '../dtos/input/authInputDto';
import { UserRepository } from '../repository/userRepository';
import { JwtPayload } from '../utils/JwtPayload';
import { AuthMapper } from '../mappers/authMapper';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import env from '../config/env';
import CloudinaryStorageService from './storage/cloudinaryStorageService';
import AppError from '../errors/AppError';


export class AuthService {
  constructor(
    private userRepository: UserRepository,
    private cloudinaryStorageService: CloudinaryStorageService,
    private readonly emailAddresses: EmailAddressVerificationService
  ) {}

  async register(data: RegisterInput): Promise<void> {

    const proof = await this.emailAddresses.check(data.email, data.requestId, data.code);
    const existingUser = await this.userRepository.findByEmail(data.email);

    if (existingUser) {
      throw new AppError('El correo electrónico ya está registrado', 409);
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const profilePicture = data.profilePicture
      ? await this.cloudinaryStorageService.upload({ ...data.profilePicture, path: 'UserImages' })
      : undefined;
    try {

      await mongoose.connection.transaction(async session => {
        await this.emailAddresses.consume(proof, session);
        await this.userRepository.create({
          name: data.name,
          email: data.email,
          document: data.document,
          passwordHash,
          profilePicture,
        }, session);
      });

    }catch(error: unknown){

      if (profilePicture) await this.cloudinaryStorageService.delete(profilePicture.path).catch(console.error);
      if ((error as { code?: number })?.code === 11000) {
        throw new AppError('El correo o documento ya está registrado.', 409);
      }
      throw error;

    }

  }

  async login(data: LoginInput): Promise<AuthLoginResponse> {

    const user = await this.userRepository.findByEmail(data.email);

    if (!user) {
      throw new AppError('Credenciales inválidas', 401);
    }

    const isValidPassword = await bcrypt.compare(
      data.password,
      user.passwordHash
    );

    if (!isValidPassword) {
      throw new AppError('Credenciales inválidas', 401);
    }

    const payload: JwtPayload = {
      userId: user._id.toString(),
      tokenVersion: user.tokenVersion ?? 0,
    };

    const token = jwt.sign(payload, env.jwtsecret, {
      expiresIn: '1d',
    });

    return AuthMapper.toAuthLoginResponse(user, token);

  }
}