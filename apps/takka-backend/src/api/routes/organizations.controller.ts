import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { CreateOrganizationDto } from '@gitroom/nestjs-libraries/dtos/organizations/create.organization.dto';
import { UpdateOrganizationDto } from '@gitroom/nestjs-libraries/dtos/organizations/update.organization.dto';

@ApiTags('Organizations')
@Controller('/organizations')
export class OrganizationsController {
  constructor(private _organizationService: OrganizationService) {}

  @Get('/')
  async list(
    @GetUserFromRequest() user: User,
    @Query('page') page = '1'
  ) {
    return this._organizationService.listForTakkaAdmin(
      user,
      Number(page) || 1
    );
  }

  @Post('/')
  async createOrganization(
    @GetUserFromRequest() user: User,
    @Body() body: CreateOrganizationDto
  ) {
    return this._organizationService.createOrganization(user, body.name);
  }

  @Put('/:id')
  async updateOrganization(
    @GetUserFromRequest() user: User,
    @Param('id') id: string,
    @Body() body: UpdateOrganizationDto
  ) {
    return this._organizationService.updateDisabled(user, id, body.disabled);
  }

  @Delete('/:id')
  async deleteOrganization(
    @GetUserFromRequest() user: User,
    @Param('id') id: string
  ) {
    return this._organizationService.deleteOrganization(user, id);
  }
}
