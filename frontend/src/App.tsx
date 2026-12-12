import { Suspense, lazy, useState, type ComponentType } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/lib/queryClient";
import { Navigate, Route, Routes } from "react-router-dom";
import { Bare, Shell } from "@/layout/Shell";
import { Skeleton, ToastProvider } from "@/components/ui";
import { AuthProvider, PublicOnly, RequireAuth } from "@/lib/auth";

const page = <M,>(load: () => Promise<M>, name: keyof M) => lazy(() => load().then((m) => ({ default: m[name] as unknown as ComponentType })));

const Login = page(() => import("@/pages/auth-forms"), "Login");
const ForgotPassword = page(() => import("@/pages/password-reset"), "ForgotPassword");
const ResetPassword = page(() => import("@/pages/password-reset"), "ResetPassword");
const Onboarding = page(() => import("@/pages/onboarding"), "Onboarding");
const Welcome = page(() => import("@/pages/welcome"), "Welcome");
const Signup = page(() => import("@/pages/auth-forms"), "Signup");
const Home = page(() => import("@/pages/home"), "Home");
const More = page(() => import("@/pages/home"), "More");
const PriceHistoryPage = page(() => import("@/pages/price-history"), "PriceHistoryPage");
const ProductForm = page(() => import("@/pages/product-form"), "ProductForm");
const ProductPage = page(() => import("@/pages/product-page"), "ProductPage");
const Scanner = page(() => import("@/pages/scanner"), "Scanner");
const SearchPage = page(() => import("@/pages/product-search"), "SearchPage");
const ChooseStore = page(() => import("@/pages/lists"), "ChooseStore");
const ListDetail = page(() => import("@/pages/lists"), "ListDetailPage");
const Lists = page(() => import("@/pages/lists"), "Lists");
const ShopMode = page(() => import("@/pages/lists"), "ShopMode");
const Aisles = page(() => import("@/pages/stores"), "Aisles");
const StoreDetail = page(() => import("@/pages/stores"), "StoreDetail");
const Stores = page(() => import("@/pages/stores"), "Stores");
const Stock = page(() => import("@/pages/stock"), "Stock");
const StockItemPage = page(() => import("@/pages/stock"), "StockItemPage");
const ReceiptReview = page(() => import("@/pages/receipts"), "ReceiptReview");
const ScanReceipt = page(() => import("@/pages/receipts"), "ScanReceipt");
const Spending = page(() => import("@/pages/receipts"), "Spending");
const RecipeDetail = page(() => import("@/pages/recipes"), "RecipeDetail");
const RecipeForm = page(() => import("@/pages/recipes"), "RecipeForm");
const Recipes = page(() => import("@/pages/recipes"), "Recipes");
const Foods = page(() => import("@/pages/foods"), "Foods");
const Menus = page(() => import("@/pages/menus"), "Menus");
const TastePage = page(() => import("@/pages/menus"), "TastePage");
const FoodPage = page(() => import("@/pages/foods"), "FoodPage");
const Utensils = page(() => import("@/pages/recipes"), "Utensils");
const Habits = page(() => import("@/pages/planner"), "Habits");
const MealEdit = page(() => import("@/pages/planner"), "MealEdit");
const Planner = page(() => import("@/pages/planner"), "Planner");
const Household = page(() => import("@/pages/household"), "Household");
const Integrations = page(() => import("@/pages/settings"), "Integrations");
const NextTrip = page(() => import("@/pages/settings"), "NextTrip");
const Notifications = page(() => import("@/pages/settings"), "Notifications");
const Settings = page(() => import("@/pages/account"), "Settings");
const ErrorPage = page(() => import("@/pages/states"), "ErrorPage");
const Forbidden = page(() => import("@/pages/states"), "Forbidden");
const Maintenance = page(() => import("@/pages/states"), "Maintenance");
const NotFound = page(() => import("@/pages/states"), "NotFound");
const OfflinePage = page(() => import("@/pages/states"), "OfflinePage");

export function App() {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
      <AuthProvider>
        <Suspense fallback={<div className="grid gap-3 p-8"><Skeleton className="w-1/3" /><Skeleton /><Skeleton className="w-2/3" /></div>}>
          <Routes>
            {/* Visiteurs */}
            <Route element={<PublicOnly />}>
              <Route element={<Bare />}>
                <Route path="/login" element={<Login />} />
                <Route path="/signup" element={<Signup />} />
              </Route>
            </Route>

            {/* Réinitialisation du mot de passe : ouverte à tous (même connecté, un lien reçu doit fonctionner) */}
            <Route element={<Bare />}>
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>

            {/* Utilisateurs connectés */}
            <Route element={<RequireAuth />}>
              <Route element={<Bare />}>
                <Route path="/onboarding" element={<Onboarding />} />
                <Route path="/welcome" element={<Welcome />} />
                <Route path="/scan" element={<Scanner />} />
                <Route path="/lists/:id/shop" element={<ShopMode />} />
              </Route>
              <Route element={<Shell />}>
                <Route path="/" element={<Home />} />
                <Route path="/more" element={<More />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/products/new" element={<ProductForm />} />
                <Route path="/products/:id" element={<ProductPage />} />
                <Route path="/products/:id/edit" element={<ProductForm />} />
                <Route path="/products/:id/prices" element={<PriceHistoryPage />} />
                <Route path="/lists" element={<Lists />} />
                <Route path="/lists/:id" element={<ListDetail />} />
                <Route path="/lists/:id/stores" element={<ChooseStore />} />
                <Route path="/stores" element={<Stores />} />
                <Route path="/stores/:id" element={<StoreDetail />} />
                <Route path="/stores/:id/aisles" element={<Aisles />} />
                <Route path="/stock" element={<Stock />} />
                <Route path="/stock/:id" element={<StockItemPage />} />
                <Route path="/lists/:id/receipt" element={<ScanReceipt />} />
                <Route path="/receipts/:id" element={<ReceiptReview />} />
                <Route path="/spending" element={<Spending />} />
                <Route path="/menus" element={<Menus />} />
                <Route path="/taste" element={<TastePage />} />
                <Route path="/foods" element={<Foods />} />
                <Route path="/foods/:id" element={<FoodPage />} />
                <Route path="/recipes" element={<Recipes />} />
                <Route path="/recipes/new" element={<RecipeForm />} />
                <Route path="/recipes/:id" element={<RecipeDetail />} />
                <Route path="/recipes/:id/edit" element={<RecipeForm />} />
                <Route path="/planner" element={<Planner />} />
                <Route path="/planner/:day/:meal" element={<MealEdit />} />
                <Route path="/next-trip" element={<NextTrip />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/settings/household" element={<Household />} />
                <Route path="/settings/utensils" element={<Utensils />} />
                <Route path="/settings/habits" element={<Habits />} />
                <Route path="/settings/integrations" element={<Integrations />} />
                <Route path="/_states/error" element={<ErrorPage />} />
                <Route path="/_states/forbidden" element={<Forbidden />} />
                <Route path="/_states/offline" element={<OfflinePage />} />
                <Route path="/_states/maintenance" element={<Maintenance />} />
                <Route path="/home" element={<Navigate to="/" replace />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
