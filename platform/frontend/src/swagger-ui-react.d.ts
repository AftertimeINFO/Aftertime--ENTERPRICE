// 1.100.0: swagger-ui-react has no type declarations of its own
declare module "swagger-ui-react" {
  import type { ComponentType } from "react";
  const SwaggerUI: ComponentType<Record<string, unknown>>;
  export default SwaggerUI;
}
declare module "swagger-ui-react/swagger-ui.css";
