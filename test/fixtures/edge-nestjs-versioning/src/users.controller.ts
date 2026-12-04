import { Controller, Get, Version } from "@nestjs/common";

@Controller("users")
export class UsersController {
  @Get()
  findAll() { return []; }

  @Get("v2")
  @Version("2")
  findV2() { return []; }
}
