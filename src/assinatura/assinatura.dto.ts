import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CheckoutDto {
  @IsString({ message: 'Plano inválido.' }) @IsNotEmpty({ message: 'Escolha um plano.' })
  plano: string;

  @IsOptional() @IsString() @MaxLength(40)
  cupom?: string;

  @IsOptional() @IsEmail({}, { message: 'E-mail inválido.' })
  emailPagador?: string;
}

export class TrocarPlanoDto {
  @IsString({ message: 'Plano inválido.' }) @IsNotEmpty({ message: 'Escolha um plano.' })
  plano: string;
}
