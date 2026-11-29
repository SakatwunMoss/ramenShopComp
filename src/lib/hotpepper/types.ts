export type LargeArea = { code: string; name: string };

export type MiddleArea = {
  code: string;
  name: string;
  large_area?: { code?: string; name?: string };
};

export type HotpepperShop = {
  id: string;
  name: string;
  address?: string;
  lat?: string;
  lng?: string;
  genre?: { name?: string };
  catch?: string;
  budget?: { name?: string };
  logo_image?: string;
  photo?: { pc?: { l?: string; m?: string } };
  urls?: { pc?: string };
  tel?: string;
  open?: string;
  close?: string;
  access?: string;
  large_area?: { code?: string; name?: string };
  middle_area?: { code?: string; name?: string };
  small_area?: { code?: string; name?: string };
};

export type GourmetResponse = {
  results: {
    results_available: number | string;
    shop?: HotpepperShop | HotpepperShop[];
    error?: { message?: string }[];
  };
};

export type LargeAreaResponse = {
  results: {
    large_area?: LargeArea | LargeArea[];
    error?: { message?: string }[];
  };
};

export type MiddleAreaResponse = {
  results: {
    middle_area?: MiddleArea | MiddleArea[];
    error?: { message?: string }[];
  };
};
