import 'katex/dist/katex.min.css';
import {startLicensedApp} from '../../licensing/startup.ts';
import Router from '../../routing/router.ts';
import {setupBioAgeCalculatorScreen} from './screens/bio-age-calculator-screen.ts';

const appContainer = document.getElementById('app')!;

void startLicensedApp(appContainer, () => {
  const showCalculator = () => setupBioAgeCalculatorScreen(appContainer);
  Router.registerRoute('/', showCalculator);
  Router.registerRoute('/bio-age-calculator', showCalculator);
  Router.initialize(appContainer);
  Router.navigate('/');
});
