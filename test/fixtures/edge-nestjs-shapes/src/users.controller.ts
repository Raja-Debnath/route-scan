import { Controller as Ctrl, Get as G } from "@nestjs/common";

export class BaseController {
  @G("shared")
  shared() { return []; }
}

@Ctrl("users")
export class UsersController extends BaseController {
  @G()
  findAll() { return []; }
}
