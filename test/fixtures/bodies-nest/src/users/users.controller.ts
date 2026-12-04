import { Controller, Get, Post, Body } from "@nestjs/common";
import { CreateUserDto } from "./dto/create-user.dto";

@Controller("users")
export class UsersController {
  @Get()
  findAll() {}

  @Post()
  create(@Body() createUserDto: CreateUserDto) {}
}

