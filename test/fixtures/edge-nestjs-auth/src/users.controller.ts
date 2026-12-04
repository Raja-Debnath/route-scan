import { Controller, Get, UseGuards } from "@nestjs/common";

@Controller("users")
export class UsersController {
  @Get()
  @RequireAuthentication()
  findAll() { return []; }

  @Get("public")
  @Public()
  findPublic() { return []; }

  @Get("guarded")
  @UseGuards(JwtAuthGuard)
  guarded() { return []; }
}
