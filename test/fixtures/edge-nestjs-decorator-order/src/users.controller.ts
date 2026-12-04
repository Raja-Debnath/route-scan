import { Controller, Get, Post } from "@nestjs/common";

@ApiTags("Users")
@Controller(["/v1/users", "/v2/users"])
export class UsersController {
  @Get()
  @ApiOkResponse()
  findAll() { return []; }

  @Post("/create")
  create() { return {}; }
}
