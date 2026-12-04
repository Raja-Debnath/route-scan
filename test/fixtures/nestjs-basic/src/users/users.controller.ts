import { Controller, Get, Post, Param, Body, Delete } from "@nestjs/common";

@Controller("users")
export class UsersController {
  @Get()
  findAll() {}

  @Get(":id")
  findOne(@Param("id") id: string) {}

  @Post()
  create(@Body() body: unknown) {}

  @Delete(":id")
  remove(@Param("id") id: string) {}
}

