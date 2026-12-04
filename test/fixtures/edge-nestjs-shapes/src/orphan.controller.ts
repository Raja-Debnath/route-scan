import { Controller, Get } from "@nestjs/common";

@Controller("orphan")
export class OrphanController {
  @Get()
  findAll() { return []; }
}
