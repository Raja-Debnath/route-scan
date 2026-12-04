import { DynamicModule, Module } from "@nestjs/common";
import { UsersController } from "./users.controller";

@Module({})
class UsersModuleDefinition {}

export const UsersModule = {
  forRoot(): DynamicModule {
    return {
      module: UsersModuleDefinition,
      controllers: [UsersController],
    };
  },
};
