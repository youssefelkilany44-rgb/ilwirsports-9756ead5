import { createFileRoute } from "@tanstack/react-router";
import { buyerGuidanceResponse } from "../lib/ucp/buyer-guidance";
export const Route=createFileRoute("/ucp-skill.txt")({
  server:{handlers:{
    GET:()=>buyerGuidanceResponse("GET",false),
    HEAD:()=>buyerGuidanceResponse("HEAD",false),
  }},
});