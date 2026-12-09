// LES cart page: full-page version of the drawer cart (same contents).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { fetchLesProducts, LES_PREVIEW_PRODUCTS, type LesProduct } from "@/lib/les/catalog";
import { readLesCart, type LesCartLine } from "@/lib/les/cart";
import { fetchLesStoreSettings, lesSettingsWhatsAppNumber } from "@/lib/les/settings";
import { LesLogo } from "@/components/les/LesLogo";
import { LesCartContents } from "@/components/les/LesCartDrawer";
import { LesFooter } from "@/components/les/LesFooter";
import { LesLangSelect } from "@/components/les/LesLangSelect";

export function LesCart() {
  const { t } = useI18n();
  const [cart, setCart] = useState<LesCartLine[]>(() => readLesCart());
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 10_000 });
  const settings = useQuery({ queryKey: ["les-settings"], queryFn: fetchLesStoreSettings, staleTime: 60_000 });
  const whatsappNumber = lesSettingsWhatsAppNumber(settings.data);
  const products: LesProduct[] = live.data && live.data.length > 0 ? live.data : LES_PREVIEW_PRODUCTS;

  useEffect(() => {
    setCart(readLesCart());
  }, []);

  return (
    <div className="les">
      <header className="les-header">
        <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
          <LesLogo className="les-logo" />
        </Link>
        <div className="les-headericons">
          <LesLangSelect />
          <Link to="/littleegyptshop" className="les-cartlink">
            {t("les.backToShop")}
          </Link>
        </div>
      </header>
      <div id="les-main">
        <LesCartContents cart={cart} products={products} whatsappNumber={whatsappNumber} onChange={setCart} />
      </div>
      <LesFooter />
    </div>
  );
}
