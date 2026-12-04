import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { AdminController } from "./admin.controller";

function getControllers() {
  return [UsersController, AdminController];
}

@Module({ controllers: [...getControllers()] })
export class AppModule {}
