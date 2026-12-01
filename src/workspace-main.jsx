import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import AssetWizard from './pages/AssetWizard.jsx';
import './workspace-base.css';

createRoot(document.getElementById('root')).render(
  <BrowserRouter><AssetWizard /></BrowserRouter>
);
