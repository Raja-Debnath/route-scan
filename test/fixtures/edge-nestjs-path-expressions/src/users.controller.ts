import { Controller, Get } from "@nestjs/common";
import { ApiPath } from "./paths";

@Controller(`${ApiPath.Rest}/users`)
export class UsersController {
  @Get()
  findAll() { return []; }
}
