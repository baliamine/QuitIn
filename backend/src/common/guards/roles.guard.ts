import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length || context.getType() !== 'http') return true;

    const request = context.switchToHttp().getRequest<{ user?: { id?: string; role?: UserRole } }>();
    const userId = request.user?.id;
    if (!userId) throw new ForbiddenException('You do not have access to this action');

    if (request.user?.role) {
      if (!roles.includes(request.user.role)) {
        throw new ForbiddenException('You do not have access to this action');
      }
      return true;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have access to this action');
    }
    return true;
  }
}
