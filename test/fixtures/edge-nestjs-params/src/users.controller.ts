import { Controller, Get, Headers, Post, Query } from "@nestjs/common";

@Controller("users")
export class UsersController {
  @Get()
  list(
    @Query("page") page: string | undefined,
    @Query("locale") locale: string | undefined,
  ): string[] {
    return [];
  }

  @Get(":id")
  read(@Query("include") include: string | undefined): string {
    return "";
  }

  @Post()
  create(
    @Headers("idempotency-key") idempotencyKey: string | undefined,
  ): string {
    return "";
  }
}
