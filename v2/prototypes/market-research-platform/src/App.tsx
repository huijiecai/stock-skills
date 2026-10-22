import { BrowserRouter, Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import DataCenter from './pages/DataCenter'
import IndexDetail from './pages/IndexDetail'
import MarketOverview from './pages/MarketOverview'
import Opportunities from './pages/Opportunities'
import SectorDetail from './pages/SectorDetail'
import StockPage from './pages/StockPage'
import Watchlist from './pages/Watchlist'
import Workbench from './pages/Workbench'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<MarketOverview />} />
          <Route path="market" element={<MarketOverview />} />
          <Route path="workbench" element={<Workbench />} />
          <Route path="watchlist" element={<Watchlist />} />
          <Route path="limits" element={<Opportunities />} />
          <Route path="opportunities" element={<Opportunities />} />
          <Route path="data" element={<DataCenter />} />
          <Route path="index/:code" element={<IndexDetail />} />
          <Route path="sector/:name" element={<SectorDetail />} />
          <Route path="stock/:code" element={<StockPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
