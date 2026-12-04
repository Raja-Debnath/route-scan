import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { HealthController } from "./health.controller";
@Module({ controllers: [UsersController, HealthController] })
export class AppModule {}
