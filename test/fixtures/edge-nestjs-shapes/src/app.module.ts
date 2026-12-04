import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { HealthController } from "./health.controller";

const controllers = [UsersController, HealthController];

@Module({ controllers })
export class AppModule {}
