// Read-only baseline; calls the same bounded diagnostic on actual public URLs.
import {checkShare} from "../../src/lib/store/share-diagnostics.server";
import type {ShareInput} from "../../src/lib/store/share-contract";
import {writeFileSync,mkdirSync} from "node:fs";
const pairs:ShareInput[]=[{kind:"product",slug:"ilwir-obsidian-energy"},{kind:"product",slug:"25-quranic-duas-for-kids-easy-to-master"},{kind:"article",slug:"25-quranic-duas-kids-free-pdf-guide"}];
const reports=[];
for(const input of pairs){const result=await checkShare(input,true,"https://mvsmlwgemeyhdeaecimf.supabase.co");reports.push({...input,...result});console.log(JSON.stringify({...input,...result}));}
mkdirSync(".qa",{recursive:true});writeFileSync(".qa/round7-share-production-baseline.json",JSON.stringify(reports,null,2));
