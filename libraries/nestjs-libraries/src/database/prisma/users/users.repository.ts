import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { Prisma, Provider } from '@prisma/client';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { UserDetailDto } from '@gitroom/nestjs-libraries/dtos/users/user.details.dto';
import { EmailNotificationsDto } from '@gitroom/nestjs-libraries/dtos/users/email-notifications.dto';

@Injectable()
export class UsersRepository {
  constructor(private _user: PrismaRepository<'user'>) {}

  getImpersonateUser(name: string) {
    return this._user.model.user.findMany({
      where: {
        OR: [
          {
            name: {
              contains: name,
            },
          },
          {
            email: {
              contains: name,
            },
          },
          {
            id: {
              contains: name,
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
      take: 10,
    });
  }

  getUserById(id: string) {
    return this._user.model.user.findFirst({
      where: {
        id,
      },
    });
  }

  getUserByEmail(email: string) {
    return this._user.model.user.findFirst({
      where: {
        email,
        providerName: Provider.LOCAL,
      },
      include: {
        picture: {
          select: {
            id: true,
            path: true,
          },
        },
      },
    });
  }

  activateUser(id: string) {
    return this._user.model.user.update({
      where: {
        id,
      },
      data: {
        activated: true,
      },
    });
  }

  getUserByProvider(providerId: string, provider: Provider) {
    return this._user.model.user.findFirst({
      where: {
        providerId,
        providerName: provider,
      },
    });
  }

  updatePassword(id: string, password: string) {
    return this._user.model.user.update({
      where: {
        id,
        providerName: Provider.LOCAL,
      },
      data: {
        password: AuthService.hashPassword(password),
      },
    });
  }

  changeAudienceSize(userId: string, audience: number) {
    return this._user.model.user.update({
      where: {
        id: userId,
      },
      data: {
        audience,
      },
    });
  }

  async getPersonal(userId: string) {
    const user = await this._user.model.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        name: true,
        lastName: true,
        bio: true,
        providerName: true,
        picture: {
          select: {
            id: true,
            path: true,
          },
        },
      },
    });

    return user;
  }

  async changePersonal(userId: string, body: UserDetailDto) {
    await this._user.model.user.update({
      where: {
        id: userId,
      },
      data: {
        name: body.name,
        lastName: body.lastName || null,
        ...(typeof body.bio !== 'undefined' ? { bio: body.bio } : {}),
        ...(typeof body.picture !== 'undefined'
          ? {
              picture: body.picture
                ? {
                    connect: {
                      id: body.picture.id,
                    },
                  }
                : {
                    disconnect: true,
                  },
            }
          : {}),
      },
    });
  }

  getPasswordHash(userId: string) {
    return this._user.model.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        password: true,
        providerName: true,
      },
    });
  }

  async getEmailNotifications(userId: string) {
    return this._user.model.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        sendSuccessEmails: true,
        sendFailureEmails: true,
        sendStreakEmails: true,
      },
    });
  }

  async updateEmailNotifications(userId: string, body: EmailNotificationsDto) {
    await this._user.model.user.update({
      where: {
        id: userId,
      },
      data: {
        sendSuccessEmails: body.sendSuccessEmails,
        sendFailureEmails: body.sendFailureEmails,
        sendStreakEmails: body.sendStreakEmails,
      },
    });
  }

  findTakkaAdmins() {
    return this._user.model.user.findMany({
      where: {
        isTakkaAdmin: true,
        activated: true,
      },
      select: {
        id: true,
        email: true,
      },
    });
  }

  updateTakkaAdmin(id: string, isTakkaAdmin: boolean) {
    return this._user.model.user.update({
      where: {
        id,
      },
      data: {
        isTakkaAdmin,
      },
      select: {
        id: true,
        isTakkaAdmin: true,
      },
    });
  }

  async listUsers(filters: {
    page?: number;
    search?: string;
    organizationId?: string;
  }) {
    const pageSize = 20;
    const pageNum = Math.max(0, (filters.page || 1) - 1);
    const search = filters.search?.trim();

    const where: Prisma.UserWhereInput = {
      ...(filters.organizationId
        ? { organizations: { some: { organizationId: filters.organizationId } } }
        : {}),
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, results] = await Promise.all([
      this._user.model.user.count({ where }),
      this._user.model.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          name: true,
          lastName: true,
          activated: true,
          isTakkaAdmin: true,
          createdAt: true,
          organizations: {
            select: {
              id: true,
              role: true,
              disabled: true,
              organization: { select: { id: true, name: true, disabled: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { email: 'asc' },
        skip: pageNum * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      results,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      total,
    };
  }

  countTakkaAdmins() {
    return this._user.model.user.count({
      where: {
        isTakkaAdmin: true,
      },
    });
  }
}
