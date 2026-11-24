import { createFileRoute } from "@tanstack/react-router";
import { buyerGuidanceResponse } from "../lib/ucp/buyer-guidance";
export const Route=createFileRoute("/skill.md")({
  server:{handlers:{
    GET:()=>buyerGuidanceResponse("GET",true),
    HEAD:()=>buyerGuidanceResponse("HEAD",true),
  }},
});