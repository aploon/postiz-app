import { IsBoolean, IsDefined } from 'class-validator';

export class UpdateTakkaAdminDto {
  @IsDefined()
  @IsBoolean()
  isTakkaAdmin: boolean;
}
