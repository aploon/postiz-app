import { IsBoolean, IsDefined } from 'class-validator';

export class UpdateOrganizationDto {
  @IsDefined()
  @IsBoolean()
  disabled: boolean;
}
