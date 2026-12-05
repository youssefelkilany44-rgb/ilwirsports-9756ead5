// @vitest-environment happy-dom
import React from "react";
import {render,screen,cleanup} from "@testing-library/react";
import {afterEach,describe,it,expect} from "vitest";
import {publicFreeRewardOfferSchema} from "@/lib/store/free-reward-public-offer";
import {FreeRewardOfferCard} from "@/components/store/PublicFreeRewardOffer";
afterEach(cleanup);
describe("R129 public reward projection",()=>{
 it("accepts only configured percentages and bounded expiry; rejects private fields",()=>{
  expect(publicFreeRewardOfferSchema.safeParse({percent:5,expiry_days:21}).success).toBe(true);
  expect(publicFreeRewardOfferSchema.safeParse({percent:10,expiry_days:1}).success).toBe(true);
  for(const bad of [{percent:15,expiry_days:21},{percent:5,expiry_days:0},{percent:5,expiry_days:91},{percent:5,expiry_days:21,code:"ILWIR-7KM3QX"},{percent:5,expiry_days:21,targets:[]}])expect(publicFreeRewardOfferSchema.safeParse(bad).success).toBe(false);
 });
 it("shows conditional terms rather than promising a universal coupon",()=>{
  render(<FreeRewardOfferCard offer={{percent:5,expiry_days:21}} signedIn={false}/>);
  expect(screen.getByText(/possible 5% reward/)).toBeTruthy();
  expect(screen.getByText(/Sign in before claiming to qualify/)).toBeTruthy();
  expect(screen.getByText(/One reward per account/)).toBeTruthy();
  expect(screen.getByText(/Not added to previous claims/)).toBeTruthy();
 });
 it("uses the actual configured rate and expiry for a signed-in account",()=>{
  render(<FreeRewardOfferCard offer={{percent:10,expiry_days:1}} signedIn/>);
  expect(screen.getByText(/possible 10% reward/)).toBeTruthy();
  expect(screen.getByText(/1 day of issue/)).toBeTruthy();
  expect(screen.queryByText(/Sign in before claiming/)).toBeNull();
 });
});
