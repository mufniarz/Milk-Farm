import { LegalDoc } from './legal-content';

const privacyIt = `
<p><strong>Ultimo aggiornamento:</strong> 27 dicembre 2026</p>
<p>Savvy Worker Inc., Harwood Heights, Illinois, USA (&ldquo;noi&rdquo;, &ldquo;ci&rdquo;) &egrave; il titolare del trattamento dei dati personali descritti nella presente informativa. Indirizzo registrato completo e numero di registrazione dell&rsquo;Illinois: da fornire. Contatto: <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a>.</p>
<p>Forniamo un&rsquo;applicazione web per la formulazione delle razioni e la gestione dell&rsquo;alimentazione (il &ldquo;Servizio&rdquo;). La presente informativa spiega quali dati personali trattiamo, perch&eacute;, per quanto tempo e quali diritti hai.</p>

<h2>1. Dati che raccogliamo</h2>
<table>
<thead><tr><th>Categoria</th><th>Esempi</th><th>Fonte</th></tr></thead>
<tbody>
<tr><td>Dati dell&rsquo;account</td><td>Nome, indirizzo email, ruolo, lingua, identificativi di autenticazione</td><td>Tu, alla registrazione o al primo accesso</td></tr>
<tr><td>Dati dell&rsquo;azienda</td><td>Nome dell&rsquo;azienda, gruppi di mandria, numero di capi, ricette, libreria alimenti, obiettivi, inventario, carichi, snapshot IOFC, scenari</td><td>Tu e il tuo team, durante l&rsquo;uso del Servizio</td></tr>
<tr><td>Dati di fatturazione</td><td>Piano di abbonamento, ID cliente e abbonamento Stripe, fatture, stato dei pagamenti</td><td>Stripe, sul tuo abbonamento</td></tr>
<tr><td>Dati di utilizzo e tecnici</td><td>Indirizzo IP, informazioni su dispositivo/browser, pagine visitate, eventi di funzionalit&agrave;, eventi di registrazione e trial</td><td>Automaticamente quando usi il Servizio</td></tr>
<tr><td>Comunicazioni</td><td>Email che invii all&rsquo;assistenza, interazioni con email di trial e onboarding</td><td>Tu e il nostro provider email</td></tr>
<tr><td>Dati di trial e anti-abuso</td><td>Data di inizio trial, email normalizzata con hash, tentativi di registrazione</td><td>Automaticamente alla registrazione al trial</td></tr>
</tbody></table>
<p>Non raccogliamo intenzionalmente dati di categorie particolari (salute, biometria, ecc.). Il Servizio &egrave; destinato a utenti business; non caricare dati personali di terzi se non autorizzato.</p>

<h2>2. Finalit&agrave; e basi giuridiche</h2>
<table>
<thead><tr><th>Finalit&agrave;</th><th>Base giuridica (GDPR Art. 6)</th></tr></thead>
<tbody>
<tr><td>Fornire il Servizio, gestire account e membri dell&rsquo;azienda</td><td>Esecuzione di un contratto</td></tr>
<tr><td>Gestione del trial, onboarding, gestione della scadenza del trial</td><td>Esecuzione di un contratto / legittimo interesse</td></tr>
<tr><td>Fatturazione, imposte e contabilit&agrave;</td><td>Esecuzione di un contratto / obbligo di legge</td></tr>
<tr><td>Sicurezza, prevenzione degli abusi, cooldown anti-abuso del trial</td><td>Legittimo interesse</td></tr>
<tr><td>Miglioramento del Servizio, analisi aggregate di utilizzo</td><td>Legittimo interesse (o consenso, ove richiesto)</td></tr>
<tr><td>Email transazionali (trial, fatturazione, inviti, sicurezza)</td><td>Esecuzione di un contratto / legittimo interesse</td></tr>
<tr><td>Email di marketing, ove inviate</td><td>Consenso, ove richiesto</td></tr>
<tr><td>Risposta a richieste di esercizio dei diritti e a contestazioni</td><td>Obbligo di legge / legittimo interesse</td></tr>
</tbody></table>
<p>Ove ci basiamo sul consenso, puoi revocarlo in qualsiasi momento senza pregiudicare il trattamento precedente.</p>

<h2>3. Ruoli di titolare e responsabile</h2>
<p>Agiamo come titolare per i dati di account, fatturazione, sito web, marketing e utilizzo. Per i contenuti dell&rsquo;azienda che carichi (alimenti, ricette, gruppi, carichi, ecc.), tu o la tua azienda siete titolari e noi agiamo come responsabile del trattamento ai sensi del nostro Data Processing Agreement (&ldquo;DPA&rdquo;). Se i contenuti dell&rsquo;azienda includono dati personali di dipendenti o addetti, sei responsabile di una base giuridica per condividerli con noi. Una copia del DPA &egrave; disponibile nell&rsquo;app o su richiesta.</p>

<h2>4. Condivisione e responsabili</h2>
<p>Condividiamo i dati personali con Google Firebase / Google Cloud (hosting, autenticazione, database, storage); Stripe (pagamenti, abbonamenti, fatturazione); e Resend (email transazionali). Attualmente non utilizziamo alcun provider di analytics di terze parti. Possiamo inoltre condividere con consulenti professionali ove necessario e con le autorit&agrave; ove richiesto dalla legge. Un elenco aggiornato dei sub-responsabili &egrave; nel DPA. Non vendiamo dati personali.</p>

<h2>5. Trasferimenti internazionali</h2>
<p>Alcuni fornitori possono trattare dati al di fuori dello Spazio Economico Europeo. In tal caso ci basiamo sulle Clausole Contrattuali Standard della Commissione Europea (Decisione di esecuzione (UE) 2021/915 o il set applicabile titolare-responsabile), con misure supplementari ove richiesto. Puoi richiederne una copia.</p>

<h2>6. Conservazione</h2>
<p>Conserviamo i dati per tutto il tempo in cui il tuo account &egrave; attivo e per i periodi indicati di seguito:</p>
<ul>
<li>Dati di account e azienda: finch&eacute; l&rsquo;account o l&rsquo;azienda esistono, e per 24 mesi dopo la chiusura o lo stato dormiente.</li>
<li>Dati di fatturazione e fiscali: per il periodo richiesto dalla normativa fiscale e contabile applicabile.</li>
<li>Dati del trial: per la durata del trial e di eventuali periodi di grazia/dormienza, poi per 24 mesi.</li>
<li>Dati anti-abuso del trial (email con hash): 90 giorni dall&rsquo;inizio del trial.</li>
<li>Comunicazioni di assistenza: 36 mesi dopo la chiusura del ticket.</li>
<li>Eventi di analytics e utilizzo: 26 mesi.</li>
<li>Backup: 90 giorni, dopodich&eacute; vengono sovrascritti.</li>
</ul>
<p>Ove un obbligo di legge o una contestazione richiedano una conservazione pi&ugrave; lunga, conserviamo i dati rilevanti per tale periodo.</p>

<h2>7. Sicurezza</h2>
<p>Adottiamo misure tecniche e organizzative adeguate al rischio, incluse controlli di accesso, permessi basati sui ruoli, crittografia in transito, registrazione dei log e verifiche di sicurezza sui fornitori. Nessun metodo di trasmissione o archiviazione &egrave; completamente sicuro. Se veniamo a conoscenza di una violazione di dati personali che possa comportare un rischio elevato per te, ti informeremo e informeremo l&rsquo;autorit&agrave; di controllo competente come richiesto.</p>

<h2>8. I tuoi diritti</h2>
<p>Ai sensi del GDPR hai diritto di accesso, rettifica, cancellazione, limitazione, opposizione, portabilit&agrave; e revoca del consenso ove applicabile; puoi proporre reclamo alla tua autorit&agrave; di controllo (per gli utenti in Italia, il Garante per la protezione dei dati personali, www.garanteprivacy.it). Scrivici a <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a>; rispondiamo entro un mese, prorogabile di altri due mesi ove necessario. Ove agiamo come responsabile per i contenuti dell&rsquo;azienda, le richieste vanno rivolte al titolare dell&rsquo;azienda; forniamo assistenza come previsto dal DPA.</p>

<h2>9. Cookie</h2>
<p>Utilizziamo esclusivamente storage di sessione/autenticazione strettamente necessario per il funzionamento del Servizio. Attualmente non utilizziamo cookie non essenziali n&eacute; analytics di terze parti. Ove una futura funzionalit&agrave; richieda consenso per analytics o tecnologie analoghe, lo chiederemo prima di impostarle e potrai modificare le tue scelte in qualsiasi momento.</p>

<h2>10. Minori</h2>
<p>Il Servizio &egrave; destinato a utenti business e non &egrave; rivolto ai minori. Non raccogliamo consapevolmente dati personali di minori.</p>

<h2>11. Modifiche</h2>
<p>Possiamo aggiornare la presente informativa. Pubblicheremo la nuova versione e, ove rilevante, informeremo i titolari degli account via email o in-app.</p>

<h2>12. Rappresentante UE (GDPR Art. 27)</h2>
<p>Poich&eacute; abbiamo sede al di fuori dell&rsquo;Unione Europea e offriamo il Servizio a utenti nello SEE, siamo tenuti a designare un rappresentante nell&rsquo;Unione. L&rsquo;identit&agrave; e i dati di contatto del rappresentante saranno pubblicati qui una volta nominato. Gli interessati e le autorit&agrave; di controllo possono contattare il rappresentante in aggiunta o in alternativa al contatto diretto con noi.</p>
<p><strong>Contatto:</strong> <a href="mailto:marcin.ufniarz@savvyworker.com">marcin.ufniarz@savvyworker.com</a></p>
`;

const termsIt = `
<p><strong>Ultimo aggiornamento:</strong> 27 dicembre 2026</p>
<p>I presenti Termini disciplinano l&rsquo;uso del Servizio da parte di un cliente business (&ldquo;Cliente&rdquo;, &ldquo;tu&rdquo;). Creando un account o utilizzando il Servizio accetti i presenti Termini.</p>

<h2>1. Chi siamo</h2>
<p>Il Servizio &egrave; fornito da Savvy Worker Inc., Harwood Heights, Illinois, USA (&ldquo;noi&rdquo;, &ldquo;ci&rdquo;). Indirizzo registrato completo e numero di registrazione dell&rsquo;Illinois: da fornire.</p>

<h2>2. Uso esclusivamente business</h2>
<p>Il Servizio &egrave; destinato ad aziende, aziende agricole e utenti professionali che agiscono nell&rsquo;esercizio della propria attivit&agrave; o professione. Utilizzando il Servizio confermi di agire nell&rsquo;esercizio di un&rsquo;attivit&agrave; o professione. Se sei un consumatore, i presenti Termini non si applicano e non devi utilizzare il Servizio.</p>

<h2>3. Il Servizio</h2>
<p>Forniamo un&rsquo;applicazione web per la formulazione delle razioni, la gestione della libreria alimenti, i range obiettivo, gli scenari, l&rsquo;inventario, i registri di carico, la reportistica di accuratezza e l&rsquo;IOFC, su base abbonamento o trial come descritto nel Servizio o in un modulo d&rsquo;ordine.</p>

<h2>4. Account e membri</h2>
<p>Il Cliente &egrave; responsabile del proprio account, dell&rsquo;accuratezza delle informazioni fornite e delle azioni dei propri membri. I membri devono essere autorizzati e le credenziali mantenute sicure. Il Cliente &egrave; responsabile degli inviti, dei ruoli e della rimozione degli accessi.</p>

<h2>5. Prova gratuita</h2>
<p>Possiamo offrire una prova gratuita per il periodo indicato alla registrazione. La prova &egrave; fornita &ldquo;cos&igrave; com&rsquo;&egrave;&rdquo; a scopo di valutazione. Al termine pu&ograve; diventare in sola lettura per un periodo di grazia e poi dormiente, come descritto nell&rsquo;Informativa sulla Privacy. Possiamo modificare o ritirare un&rsquo;offerta di prova in qualsiasi momento. Salvo che il Cliente converta espressamente a un piano a pagamento, non &egrave; dovuto alcun canone di abbonamento.</p>

<h2>6. Corrispettivi e fatturazione</h2>
<p>I piani a pagamento sono fatturati anticipatamente tramite Stripe. I corrispettivi escludono IVA e altre imposte, aggiunte ove applicabile. Gli abbonamenti si rinnovano automaticamente salvo disdetta prima del rinnovo. Possiamo modificare i prezzi al rinnovo dandone comunicazione.</p>

<h2>7. Contenuti del Cliente e propriet&agrave;</h2>
<p>Il Cliente conserva la propriet&agrave; dei dati dell&rsquo;azienda che carica e ci concede una licenza limitata per ospitare, trattare e trasmettere tali dati esclusivamente al fine di fornire il Servizio e come descritto nel DPA. Non utilizziamo i contenuti dell&rsquo;azienda per attivit&agrave; di marketing n&eacute; per addestrare modelli di terzi senza autorizzazione.</p>

<h2>8. Protezione dei dati</h2>
<p>Il DPA si applica al nostro trattamento dei contenuti dell&rsquo;azienda per conto del Cliente. L&rsquo;Informativa sulla Privacy si applica ai nostri trattamenti in qualit&agrave; di titolare.</p>

<h2>9. Uso accettabile</h2>
<p>Il Cliente non deve: (a) utilizzare il Servizio illegalmente; (b) caricare codice dannoso; (c) tentare di accedere ai dati di un&rsquo;altra azienda; (d) effettuare reverse engineering salvo ove consentito dalla legge; (e) rivendere o concedere in sublicenza senza consenso scritto; (f) utilizzare il Servizio per realizzare un prodotto concorrente; (g) sovraccaricare o interrompere il Servizio.</p>

<h2>10. Sospensione e risoluzione</h2>
<p>Possiamo sospendere o risolvere in caso di violazione sostanziale, mancato pagamento o uso che crei rischio per altri clienti o per noi. Alla risoluzione il Cliente pu&ograve; esportare i propri dati entro 30 giorni; successivamente i dati sono trattati secondo l&rsquo;Informativa sulla Privacy.</p>

<h2>11. Propriet&agrave; intellettuale</h2>
<p>Noi e i nostri licenzianti siamo titolari del Servizio, inclusi software, documentazione e modelli. Il Cliente riceve un diritto non esclusivo e non trasferibile di utilizzare il Servizio per la durata dell&rsquo;abbonamento.</p>

<h2>12. Garanzie</h2>
<p>Il Servizio &egrave; fornito &ldquo;cos&igrave; com&rsquo;&egrave;&rdquo; e &ldquo;come disponibile&rdquo;. Non garantiamo un funzionamento ininterrotto, privo di errori o idoneo a uno scopo particolare. Nulla esclude le garanzie che non possono essere escluse ai sensi della legge applicabile.</p>

<h2>13. Limitazione di responsabilit&agrave;</h2>
<p>Nella misura massima consentita dalla legge, la nostra responsabilit&agrave; complessiva derivante da o connessa al Servizio &egrave; limitata ai corrispettivi pagati dal Cliente nei 12 mesi precedenti l&rsquo;evento. Non siamo responsabili di danni indiretti, incidentali, speciali o consequenziali, n&eacute; di perdita di profitto, ricavi, dati o avviamento. Tali limiti non si applicano a dolo, colpa grave o responsabilit&agrave; che non pu&ograve; essere limitata dalla legge.</p>

<h2>14. Manleva</h2>
<p>Ciascuna parte manlever&agrave; l&rsquo;altra rispetto a pretese di terzi nella misura in cui siano causate dalla violazione dei presenti Termini o della legge applicabile da parte della parte manlevante.</p>

<h2>15. Riservatezza</h2>
<p>Ciascuna parte mantiene riservate le informazioni confidenziali dell&rsquo;altra e le utilizza solo per eseguire o ricevere il Servizio.</p>

<h2>16. Forza maggiore</h2>
<p>Nessuna parte &egrave; responsabile di ritardi o inadempimenti causati da eventi al di fuori del suo ragionevole controllo.</p>

<h2>17. Legge applicabile e controversie</h2>
<p>I presenti Termini sono disciplinati dalla legge dello Stato dell&rsquo;Illinois, USA, senza riguardo alle sue norme sui conflitti di legge. I tribunali statali e federali situati nella Contea di Cook, Illinois, hanno giurisdizione esclusiva, salve le norme inderogabili. Il GDPR e le altre normative sulla protezione dei dati applicabili si applicano al trattamento dei dati personali di soggetti UE/SEE indipendentemente da tale scelta di legge.</p>

<h2>18. Modifiche</h2>
<p>Possiamo aggiornare i presenti Termini. Le modifiche rilevanti saranno comunicate via email o in-app prima della loro efficacia. L&rsquo;uso continuato dopo la data di efficacia costituisce accettazione.</p>

<h2>19. Disposizioni generali</h2>
<p>Se una disposizione &egrave; inapplicabile, le restanti restano in vigore. I presenti Termini, il DPA e il modulo d&rsquo;ordine costituiscono l&rsquo;intero accordo.</p>
`;

export const LEGAL_DOCS_IT: Record<string, LegalDoc> = {
  privacy: { slug: 'privacy', title: 'Informativa sulla Privacy', html: privacyIt },
  terms: { slug: 'terms', title: 'Termini di Servizio', html: termsIt },
};
