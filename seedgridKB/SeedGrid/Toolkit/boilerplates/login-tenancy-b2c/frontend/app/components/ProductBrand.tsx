"use client";

import { PRODUCT_NAME } from "@/lib/brand";

import { SeedGridLogo } from "./SeedGridLogo";

/**
 * Marca do produto no corpo das telas (login, inicio): o desenho da marca + o NOME DO PRODUTO (lib/brand.ts).
 * Nao usa o logo completo com o wordmark fixo "Report": o nome vem de NEXT_PUBLIC_PRODUCT_NAME (P180.F2.T17).
 */
export function ProductBrand({ height = 56 }: { readonly height?: number }) {
  return (
    <div
      data-testid="product-brand"
      style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, maxWidth: "100%" }}
    >
      <span aria-hidden="true" style={{ display: "inline-flex" }}>
        <SeedGridLogo height={height} />
      </span>
      <span style={{ fontSize: Math.round(height * 0.5), fontWeight: 700, lineHeight: 1.1, overflowWrap: "anywhere" }}>
        {PRODUCT_NAME}
      </span>
    </div>
  );
}
