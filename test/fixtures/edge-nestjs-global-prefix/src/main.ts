import { NestFactory } from "@nestjs/core";
import { VersioningType } from "@nestjs/common";
import { AppModule } from "./app.module";
import { API_PREFIX, API_VERSION, UNPREFIXED_ROUTES } from "./config";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix(API_PREFIX, { exclude: [...UNPREFIXED_ROUTES] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_VERSION });
  await app.listen(3000);
}
bootstrap();
