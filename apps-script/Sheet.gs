/*
 * The Google Sheet: every tab, column and formula in one place.
 * Code.gs uses this to build a new sheet or to repair a formula that someone broke.
 */
var Spec = (function () {
  'use strict';

  // EXPENSES columns A to W are written by the app. X to AB are formulas.
  var EXP = [
    ['no', 'Entry no'], ['at', 'Date & time'], ['lr', 'LR no'], ['type', 'Expense type'], ['amount', 'Amount ₹'], ['reason', 'Reason'], ['paidTo', 'Paid to'],
    ['branch', 'Branch'], ['vehicle', 'Truck no'], ['by', 'Entered by'], ['photo', 'Bill / photo'], ['status', 'Status'], ['charge', 'Bill to customer?'], ['why', 'If not billed, why'],
    ['decidedBy', 'Approved / rejected by'], ['decidedAt', 'Decision time'], ['note', 'Note'], ['paidBy', 'Paid by'], ['paidAt', 'Paid time'], ['ref', 'Payment ref / UTR'],
    ['flags', 'Warnings'], ['bill', 'Customer pays ₹'], ['cid', 'App id']
  ];

  // Sum of counted money on an LR for one register column.
  function head(h) { return '=ARRAYFORMULA(IF($A$4:$A="","",SUMIF(EXPENSES!$C$2:$C&"|"&EXPENSES!$Z$2:$Z,$A$4:$A&"|' + h + '",EXPENSES!$AA$2:$AA)))'; }
  function lr(col) { return "IFNA(VLOOKUP($A$4:$A,'LR DATA'!$A$2:$S," + col + ',FALSE),"")'; }
  function lr0(col) { return "IFNA(VLOOKUP($A$4:$A,'LR DATA'!$A$2:$S," + col + ',FALSE),0)'; }
  function rows(f) { return '=ARRAYFORMULA(IF($A$4:$A="","",' + f + '))'; }
  function total(c) { return '=SUBTOTAL(109,' + c + '4:' + c + ')'; }

  var TABS = [
    { name: 'DASHBOARD', color: '#111111', note: 'What needs your attention today', widths: [230, 150, 90, 40, 210, 130, 90, 40, 210, 130, 90],
      cells: {
        A1: 'AtoZ Cargo Movers: expense control', A2: 'Everything here updates by itself. Do not type on this tab.',
        A4: 'Needs action', B4: 'Amount ₹', C4: 'Count',
        A5: 'Waiting for approval', B5: '=SUMIF(EXPENSES!L2:L,"WAITING",EXPENSES!E2:E)', C5: '=IFERROR(COUNTUNIQUEIFS(EXPENSES!A2:A,EXPENSES!L2:L,"WAITING"),0)',
        A6: 'Approved, not paid yet', B6: '=SUMIF(EXPENSES!L2:L,"APPROVED",EXPENSES!E2:E)', C6: '=IFERROR(COUNTUNIQUEIFS(EXPENSES!A2:A,EXPENSES!L2:L,"APPROVED"),0)',
        A7: 'Add to the next bill', B7: "=SUMIFS('LR SUMMARY'!R4:R,'LR SUMMARY'!P4:P,\"\")", C7: "=COUNTIFS('LR SUMMARY'!R4:R,\">0\",'LR SUMMARY'!P4:P,\"\")",
        A8: 'Missed on bills already made', B8: "=SUM('LR SUMMARY'!R4:R)-B7", C8: "=COUNTIF('LR SUMMARY'!R4:R,\">0\")-C7",
        A9: 'Spent, LR number not made yet', B9: '=SUMIFS(EXPENSES!E2:E,EXPENSES!C2:C,"LR PENDING",EXPENSES!L2:L,"<>REJECTED",EXPENSES!L2:L,"<>CANCELLED")', C9: '=COUNTIFS(EXPENSES!C2:C,"LR PENDING",EXPENSES!L2:L,"<>REJECTED",EXPENSES!L2:L,"<>CANCELLED")',
        A10: 'Problems to check', C10: '=COUNTA(FILTER(CHECKS!A4:A,CHECKS!A4:A<>""))-COUNTIF(CHECKS!A4,"No problems found")',
        A11: 'Not billed, goods at the border', C11: "=COUNTIF('NOT BILLED'!H4:H,\"?*\")",
        A12: 'Paid so far', B12: '=SUMIF(EXPENSES!L2:L,"PAID",EXPENSES!E2:E)', C12: '=IFERROR(COUNTUNIQUEIFS(EXPENSES!A2:A,EXPENSES!L2:L,"PAID"),0)',
        A13: 'LRs in register, not billed yet', B13: "=SUMIF('LR DATA'!H2:H,\"\",'LR DATA'!Q2:Q)", C13: "=COUNTIFS('LR DATA'!A2:A,\"?*\",'LR DATA'!H2:H,\"\",'LR DATA'!Q2:Q,\">0\")",
        E4: 'By expense type', F4: 'Amount ₹', G4: 'Lines',
        E5: '=IFERROR(QUERY(EXPENSES!A2:AA,"select D, sum(AA), count(AA) where AA > 0 group by D order by sum(AA) desc label sum(AA) \'\', count(AA) \'\'",0),"No approved expenses yet")',
        I4: 'By branch', J4: 'Amount ₹', K4: 'Lines',
        I5: '=IFERROR(QUERY(EXPENSES!A2:AA,"select H, sum(AA), count(AA) where AA > 0 group by H order by sum(AA) desc label sum(AA) \'\', count(AA) \'\'",0),"No approved expenses yet")',
        A19: 'By person', B19: 'Entered ₹', C19: 'Lines',
        A20: '=IFERROR(QUERY(EXPENSES!A2:AA,"select J, sum(E), count(E) where A is not null and L <> \'CANCELLED\' group by J order by sum(E) desc label sum(E) \'\', count(E) \'\'",0),"No entries yet")'
      }, money: ['B5:B13', 'F5:F40', 'J5:J40', 'B20:B60'], heads: ['A4:C4', 'E4:G4', 'I4:K4', 'A19:C19'] },

    { name: 'EXPENSES', color: '#111111', header: 1, freezeCols: 3, headers: EXP.map(function (c) { return c[1]; }).concat(['Customer', 'Bill no', 'Register column', 'Counted ₹', 'To bill ₹']),
      widths: [80, 140, 100, 110, 95, 220, 150, 110, 130, 110, 120, 100, 110, 140, 130, 140, 170, 110, 140, 140, 230, 70, 60, 120, 90, 190, 95, 95],
      cells: {
        X1: '={"Customer";ARRAYFORMULA(IF(A2:A="","",IF(C2:C="OFFICE","OFFICE",IF(C2:C="LR PENDING","LR PENDING",IFNA(VLOOKUP(C2:C&"",\'LR DATA\'!A2:S,3,FALSE),"NOT IN REGISTER")))))}',
        Y1: '={"Bill no";ARRAYFORMULA(IF(A2:A="","",IFNA(VLOOKUP(C2:C&"",\'LR DATA\'!A2:S,8,FALSE),"")))}',
        Z1: '={"Register column";ARRAYFORMULA(IF(A2:A="","",IFNA(VLOOKUP(D2:D,LISTS!A2:D,4,FALSE),"N/A")))}',
        AA1: '={"Counted ₹";ARRAYFORMULA(IF(A2:A="","",IF((L2:L="APPROVED")+(L2:L="PAID"),E2:E,0)))}',
        AB1: '={"To bill ₹";ARRAYFORMULA(IF(A2:A="","",IF((M2:M="YES")*(AA2:AA<>0),IF(ISNUMBER(V2:V),V2:V,AA2:AA),0)))}'
      }, money: ['E2:E', 'V2:V', 'AA2:AB'], dates: ['B2:B', 'P2:P', 'S2:S'], text: ['C2:C', 'F2:G', 'I2:I', 'N2:N', 'Q2:Q', 'T2:U', 'W2:W'] },

    { name: 'LR SUMMARY', color: '#111111', header: 3, freezeCols: 1, note: 'One row per LR: what was spent, what the customer must pay, and whether it reached the bill. Row 2 adds up the rows you can see, so filter by customer or branch.',
      headers: ['LR no', 'Date', 'Customer', 'Branch', 'Route', 'Truck no', 'Truck paid ₹', 'Detention ₹', 'Labour ₹', 'Custom & slot ₹', 'Commission ₹', 'Other ₹', 'Total spent ₹', 'Waiting ₹', 'Customer must pay ₹', 'Bill no', 'Extra on bill ₹', 'Still to recover ₹', 'Billing status', 'Register cost ₹', 'Billing ₹', 'Profit ₹', 'Main LR (linked job)', 'Whole job spent ₹'],
      widths: [100, 95, 120, 120, 230, 130, 95, 95, 95, 105, 105, 95, 105, 95, 110, 100, 100, 110, 230, 105, 105, 105, 110, 105],
      cells: {
        A2: '=COUNTA(FILTER(A4:A,A4:A<>""))&" LRs"',
        A4: '=LET(k,\'LR DATA\'!A2:A,d,\'LR DATA\'!B2:B,seen,ARRAYFORMULA(COUNTIF(EXPENSES!C2:C,k)>0),r,IFNA(SORT(FILTER(k,k<>""),FILTER(seen,k<>""),FALSE,FILTER(ARRAYFORMULA(IF(ISNUMBER(d),d,0)),k<>""),FALSE),""),e,IFNA(UNIQUE(FILTER(ARRAYFORMULA(EXPENSES!C2:C&""),EXPENSES!C2:C<>"",EXPENSES!C2:C<>"OFFICE")),""),x,IFNA(FILTER(e,ISNA(MATCH(e,r,0))),""),a,VSTACK(x,r),FILTER(a,a<>""))',
        B4: rows(lr(2)), C4: rows("IF($A$4:$A=\"LR PENDING\",\"LR PENDING\",IFNA(VLOOKUP($A$4:$A,'LR DATA'!$A$2:$S,3,FALSE),\"NOT IN REGISTER\"))"), D4: rows(lr(4)),
        E4: rows('IF(' + lr(5) + '="","",' + lr(5) + '&" → "&' + lr(6) + ')'), F4: rows(lr(7)),
        G4: head('FREIGHT'), H4: head('DETENTION'), I4: head('LOADING & UNLOADING'), J4: head('CUSTOM & SLOT CHARGES'), K4: head('COMMISSION'), L4: head('N/A'),
        M4: rows('SUMIF(EXPENSES!$C$2:$C,$A$4:$A,EXPENSES!$AA$2:$AA)'),
        N4: rows('SUMIF(EXPENSES!$C$2:$C&"|"&EXPENSES!$L$2:$L,$A$4:$A&"|WAITING",EXPENSES!$E$2:$E)'),
        O4: rows('SUMIF(EXPENSES!$C$2:$C,$A$4:$A,EXPENSES!$AB$2:$AB)'),
        P4: rows(lr(8)),
        Q4: rows(lr0(18) + "+SUMIF('EXTRA BILLS'!$C$2:$C,$A$4:$A,'EXTRA BILLS'!$D$2:$D)"),
        // Several LRs can share one bill and the extra is often typed on only one of them, so compare bill totals and share the gap.
        R4: '=LET(o,O4:O,q,Q4:Q,p,P4:P,bo,ARRAYFORMULA(SUMIF(p,p,o)),bq,ARRAYFORMULA(SUMIF(p,p,q)),ARRAYFORMULA(IF(A4:A="","",ROUND(IF(N(+o)=0,0,IF(p="",IF(o>q,o-q,0),IF(bo>bq,o*(bo-bq)/bo,0))),2))))',
        S4: rows('IF(O4:O=0,"",IF(R4:R=0,"OK, on the bill",IF(P4:P="","ADD TO BILL","MISSED: bill "&P4:P&" already made")))'),
        T4: rows([10, 12, 13, 14, 15, 16].map(lr0).join('+')), U4: rows(lr0(17)), V4: rows('IF(U4:U=0,"",U4:U-T4:T)'),
        W4: rows("IFNA(VLOOKUP($A$4:$A,'LR LINKS'!$A$2:$B,2,FALSE),IF(COUNTIF('LR LINKS'!$B$2:$B,$A$4:$A),$A$4:$A,\"\"))"),
        X4: rows('IF(W4:W="",M4:M,SUMIF(W4:W,W4:W,M4:M))')
      }, totals: 'GHIJKLMNOQRTUV', money: ['G2:O', 'Q2:R', 'T2:V', 'X2:X'], days: ['B4:B'] },

    { name: 'BILL SUMMARY', color: '#111111', header: 3, freezeCols: 1, note: 'One row per bill: every LR on it, what it was billed, and any expense the customer should have paid but did not.',
      headers: ['Bill no', 'Bill date', 'Customer', 'LRs', 'LR numbers', 'Bill total ₹', 'Agreed billing ₹', 'Billed less than agreed ₹', 'Spent in tool ₹', 'Customer must pay ₹', 'Extra on bill ₹', 'Missed ₹', 'Register cost ₹', 'Profit ₹'],
      widths: [130, 95, 120, 60, 260, 110, 110, 130, 110, 120, 110, 100, 110, 110],
      cells: {
        A2: '=COUNTA(FILTER(A4:A,A4:A<>""))&" bills"',
        A4: '=IFNA(LET(b,\'LR DATA\'!H2:H,d,\'LR DATA\'!I2:I,q,UNIQUE(FILTER(b,b<>"")),SORT(q,ARRAYFORMULA(SUMIF(\'LR SUMMARY\'!P4:P,q,\'LR SUMMARY\'!O4:O)>0),FALSE,ARRAYFORMULA(N(IFNA(VLOOKUP(q,\'LR DATA\'!H2:I,2,FALSE),0))),FALSE)),"")',
        B4: rows("IFNA(VLOOKUP($A$4:$A,'LR DATA'!$H$2:$I,2,FALSE),\"\")"), C4: rows("IFNA(XLOOKUP($A$4:$A,'LR DATA'!$H$2:$H,'LR DATA'!$C$2:$C),\"\")"), D4: rows("COUNTIF('LR DATA'!$H$2:$H,$A$4:$A)"),
        E4: '=MAP(A4:A,LAMBDA(b,IF(b="","",TEXTJOIN(", ",TRUE,FILTER(\'LR DATA\'!$A$2:$A,\'LR DATA\'!$H$2:$H=b)))))',
        F4: rows("SUMIF('LR DATA'!$H$2:$H,$A$4:$A,'LR DATA'!$S$2:$S)"), G4: rows("SUMIF('LR DATA'!$H$2:$H,$A$4:$A,'LR DATA'!$Q$2:$Q)"), H4: rows('IF((F4:F>0)*(G4:G>F4:F+1),G4:G-F4:F,0)'),
        I4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$M$4:$M)"), J4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$O$4:$O)"), K4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$Q$4:$Q)"), L4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$R$4:$R)"),
        M4: rows("SUMIF('LR SUMMARY'!$P$4:$P,$A$4:$A,'LR SUMMARY'!$T$4:$T)"), N4: rows('F4:F-M4:M')
      }, totals: 'FGHIJKLMN', money: ['F2:N'], days: ['B4:B'] },

    { name: 'CUSTOMER SUMMARY', color: '#111111', header: 3, freezeCols: 1, note: 'One row per customer: billing, what is not billed yet, and extra expenses still to recover.',
      headers: ['Customer', 'LRs', 'Agreed billing ₹', 'LRs not billed', 'Not billed yet ₹', 'Spent in tool ₹', 'Waiting ₹', 'Customer must pay ₹', 'Still to recover ₹', 'Extra cost we bear ₹', 'Register cost ₹', 'Profit ₹', 'Profit %'],
      widths: [160, 70, 125, 100, 120, 120, 100, 135, 130, 140, 120, 120, 80],
      cells: {
        A2: '=COUNTA(FILTER(A4:A,A4:A<>""))&" customers"',
        A4: '=IFNA(LET(c,\'LR DATA\'!C2:C,q,UNIQUE(FILTER(c,c<>"")),SORT(q,ARRAYFORMULA(SUMIF(\'LR DATA\'!C2:C,q,\'LR DATA\'!Q2:Q)),FALSE)),"")',
        B4: rows("COUNTIF('LR DATA'!$C$2:$C,$A$4:$A)"), C4: rows("SUMIF('LR DATA'!$C$2:$C,$A$4:$A,'LR DATA'!$Q$2:$Q)"),
        D4: rows("COUNTIF('LR DATA'!$C$2:$C&\"|\"&'LR DATA'!$H$2:$H&\"|\"&('LR DATA'!$Q$2:$Q>0),$A$4:$A&\"||TRUE\")"), E4: rows("SUMIF('LR DATA'!$C$2:$C&\"|\"&'LR DATA'!$H$2:$H,$A$4:$A&\"|\",'LR DATA'!$Q$2:$Q)"),
        F4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$M$4:$M)"), G4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$N$4:$N)"), H4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$O$4:$O)"), I4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$R$4:$R)"),
        J4: rows(['AA', 'AB'].map(function (c) { return 'SUMIF(EXPENSES!$X$2:$X&"|"&((EXPENSES!$Z$2:$Z="FREIGHT")+(EXPENSES!$Z$2:$Z="COMMISSION")),$A$4:$A&"|0",EXPENSES!$' + c + '$2:$' + c + ')'; }).join('-')),
        K4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$T$4:$T)"), L4: rows("SUMIF('LR SUMMARY'!$C$4:$C,$A$4:$A,'LR SUMMARY'!$V$4:$V)"), M4: rows('IF(C4:C=0,"",L4:L/C4:C)')
      }, totals: 'BCDEFGHIJKL', money: ['C2:C', 'E2:L'], percent: ['M4:M'] },

    { name: 'TO BILL', color: '#c62828', header: 3, freezeCols: 2, note: 'Open this before making any bill. It lists every approved expense the customer must pay that is not on a bill yet. Choose a customer in B2, or clear B2 to see all.',
      headers: ['Customer', 'LR no', 'Entry no', 'Date', 'Expense', 'Amount ₹', 'Reason', 'Bill / photo', 'Bill no', 'What to do'],
      widths: [130, 110, 80, 100, 120, 100, 240, 130, 100, 320],
      cells: {
        A2: 'Customer →', B2: 'ALL', E2: 'Total', F2: '=SUM(F4:F)',
        A4: '=LET(l,ARRAYFORMULA(EXPENSES!C2:C&""),gap,ARRAYFORMULA(IFNA(VLOOKUP(l,\'LR SUMMARY\'!A4:R,18,FALSE),0)),b,EXPENSES!Y2:Y,w,ARRAYFORMULA(IF(b="","Add to the next bill as OTHER","Bill "&b&" is already made. Raise an extra bill and write it in EXTRA BILLS")),t,HSTACK(EXPENSES!X2:X,l,EXPENSES!A2:B,EXPENSES!D2:D,EXPENSES!AB2:AB,EXPENSES!F2:F,EXPENSES!K2:K,b,w),IFNA(SORT(FILTER(t,ARRAYFORMULA(N(+EXPENSES!AB2:AB)>0),ARRAYFORMULA(N(+gap)>0),ARRAYFORMULA((B2="ALL")+(B2="")+(EXPENSES!X2:X=B2)>0)),1,TRUE,2,TRUE,3,TRUE),"Nothing to add"))'
      }, money: ['F2:F'], days: ['D4:D'] },

    { name: 'NOT BILLED', color: '#c62828', header: 3, freezeCols: 2, note: 'Every LR that has no bill yet, oldest first, and where the goods are lying. Choose a customer in B2, or clear B2 to see all.',
      headers: ['Customer', 'LR no', 'Date', 'Days', 'From', 'To', 'Truck no', 'Godown', 'POD received', 'Billing ₹', 'Extra to add ₹', 'What to do'],
      widths: [130, 110, 95, 65, 150, 150, 130, 110, 110, 110, 110, 220],
      cells: {
        A2: 'Customer →', B2: 'ALL', I2: 'Total', J2: '=SUM(J4:J)', K2: '=SUM(K4:K)',
        A4: '=LET(k,\'LR DATA\'!A2:A,c,\'LR DATA\'!C2:C,d,\'LR DATA\'!B2:B,g,\'LR DATA\'!U2:U,pod,\'LR DATA\'!V2:V,amt,\'LR DATA\'!Q2:Q,x,ARRAYFORMULA(IFNA(VLOOKUP(k,\'LR SUMMARY\'!A4:R,18,FALSE),0)),' +
          't,HSTACK(c,k,d,ARRAYFORMULA(IF(ISNUMBER(d),INT(TODAY()-d),"")),\'LR DATA\'!E2:G,ARRAYFORMULA(IF(REGEXMATCH(g,"^(OTHER|DELIVERED|SURVEY|IMPORT|EXPORT)?$"),"",g)),pod,amt,x,ARRAYFORMULA(IF(ISNUMBER(pod),"POD is here. Make the bill","Get the POD"))),' +
          'IFNA(SORT(FILTER(t,k<>"",\'LR DATA\'!H2:H="",ARRAYFORMULA(N(+amt)>0),ARRAYFORMULA((B2="ALL")+(B2="")+(c=B2)>0)),3,TRUE),"Everything is billed"))'
      }, money: ['J2:K'], days: ['C4:C', 'I4:I'] },

    { name: 'CHECKS', color: '#c62828', header: 3, note: 'Problems found automatically. Each one tells you what to do.',
      headers: ['Problem', 'Entry / LR', 'LR no', 'Amount ₹', 'Entered by', 'Date', 'Customer', 'What to do'],
      widths: [260, 100, 110, 100, 130, 100, 130, 420],
      cells: {
        A4: '=LET(no,EXPENSES!A2:A,at,EXPENSES!B2:B,l,EXPENSES!C2:C,am,EXPENSES!E2:E,by,EXPENSES!J2:J,st,EXPENSES!L2:L,fl,EXPENSES!U2:U,cu,EXPENSES!X2:X,' +
          'alive,ARRAYFORMULA((st="WAITING")+(st="APPROVED")+(st="PAID")>0),' +
          'one,IFNA(FILTER(HSTACK(fl,no,l,am,by,at,cu,ARRAYFORMULA(IF(st="WAITING","Check before you approve","Already "&LOWER(st)&". Check once"))),alive,fl<>""),""),' +
          'old,IFNA(FILTER(HSTACK(ARRAYFORMULA(IF(no="","","WAITING MORE THAN 2 DAYS")),no,l,am,by,at,cu,ARRAYFORMULA(IF(no="","","Approve or reject it"))),st="WAITING",ARRAYFORMULA(N(+at)<NOW()-2)),""),' +
          'x,\'LR SUMMARY\'!A4:A,rc,ARRAYFORMULA(IFNA(VLOOKUP(x,\'LR DATA\'!A2:S,12,FALSE)+VLOOKUP(x,\'LR DATA\'!A2:S,13,FALSE)+VLOOKUP(x,\'LR DATA\'!A2:S,14,FALSE),0)),' +
          'tc,ARRAYFORMULA(N(+\'LR SUMMARY\'!H4:H)+N(+\'LR SUMMARY\'!I4:I)+N(+\'LR SUMMARY\'!J4:J)),' +
          'df,IFNA(FILTER(HSTACK(ARRAYFORMULA(IF(x="","","REGISTER AND TOOL DO NOT MATCH")),x,x,ARRAYFORMULA(rc-tc),ARRAYFORMULA(IF(x="","","")),\'LR SUMMARY\'!B4:B,\'LR SUMMARY\'!C4:C,ARRAYFORMULA("Detention + labour + custom: register "&TEXT(rc,"#,##0")&", tool "&TEXT(tc,"#,##0")&". Correct the register")),tc>0,ARRAYFORMULA(ABS(rc-tc)>1)),""),' +
          'k,\'LR DATA\'!A2:A,two,IFNA(FILTER(HSTACK(ARRAYFORMULA(IF(k="","","SAME LR TWICE IN REGISTER")),k,ARRAYFORMULA(REGEXEXTRACT(k&"","^[^/]*")),\'LR DATA\'!Q2:Q,ARRAYFORMULA(IF(k="","","")),\'LR DATA\'!B2:C,ARRAYFORMULA(IF(k="","","Keep one row in GR REGISTER"))),REGEXMATCH(k&"","^\\d{4,}/\\d+$")),""),' +
          'need,{"GR NO.";"Date";"BILLING PARTY";"BRANCH";"From";"TO";"VEHICLE NO.";"CH. NO.";"BILL NO.";"B.DATE";"FRIEGHT";"TDS";"DETENTION";"LOADING & UNLOADING";"CUSTOM & SLOT CHARGES";"N/A";"COMMISSION";"BILLING";"GST";"OTHER";"F.AMT";"WAREHOUSE";"POD RECEIVED DATE"},' +
          'gone,IFNA(FILTER(need,ISNA(MATCH(need,ARRAYFORMULA(TRIM(INDIRECT("\'GR REGISTER\'!1:1"))),0))),""),e,ARRAYFORMULA(IF(gone="","","")),' +
          'miss,HSTACK(ARRAYFORMULA(IF(gone="","","COLUMN MISSING IN GR REGISTER")),gone,e,e,e,e,e,ARRAYFORMULA(IF(gone="","","Paste the register with this heading in row 1"))),' +
          'a,ARRAYFORMULA(IFNA(VSTACK(miss,one,old,df,two),"")),f,FILTER(a,INDEX(a,0,1)<>""),IFNA(f,"No problems found"))'
      }, money: ['D4:D'], days: ['F4:F'] },

    { name: 'GR REGISTER', color: '#f5b700', header: 1, paste: true, headers: ['ID', 'POD STATUS', 'BILLING STATUS', 'BRANCH', 'GR NO.', 'Date', 'BILLING PARTY', 'WAREHOUSE', 'Consingor', 'Consignee', 'Nag', 'Weight', 'From', 'TO', 'VEHICLE NO.', 'INVOICE NO', 'Vehicle type', 'SIZE', 'PROFET/LOSS', 'CH. NO.', 'DATE-2', 'FRIEGHT', 'DETENTION', 'LOADING & UNLOADING', 'CUSTOM & SLOT CHARGES', 'N/A', 'COMMISSION', 'TOTAL FRT', 'ADVANCE', 'TDS', 'BALANCE', 'BILLING', 'BROKER NAME.', 'OWN. NAME', 'PAN CARD', 'DECLARATION', 'POD RECEIVED DATE', 'BILL NO.', 'B.DATE', 'GST', 'OTHER', 'F.AMT', 'GRAND TOTAL FREIGHT AMOUNT', 'BILL SUBMISSION DATE', 'COURIER DATE', 'STORAGE DAYS', 'VEHICLE PLACED BY'], cells: {} },
    { name: 'EXTRA BILLS', color: '#f5b700', header: 1, headers: ['Extra bill no', 'Date', 'LR no', 'Amount ₹', 'Remark'], widths: [130, 100, 110, 110, 300], cells: {}, money: ['D2:D'], days: ['B2:B'], text: ['C2:C'] },
    { name: 'USERS', color: '#f5b700', header: 1, headers: ['Name', 'PIN', 'Role', 'Branch', 'Active'], widths: [180, 90, 130, 140, 80], cells: { G1: 'Add a person: type a name and a 4-digit PIN in the yellow cells. They can log in at once.', G2: 'Remove a person: change Active to NO.', G3: 'Approver (can approve and pay): change Role to APPROVER and use 6 digits.' }, text: ['B2:B'] },
    { name: 'LISTS', color: '#f5b700', header: 1, headers: ['Type', 'English', 'Hindi', 'Register column', 'Bill to customer?', 'Photo needed?', 'Limit ₹', 'Reasons (English|Hindi, one per line)', 'Active', '', 'Branches', '', 'Setting', 'Value'], widths: [120, 140, 150, 200, 130, 115, 90, 300, 70, 30, 150, 30, 200, 240], cells: {} },
    { name: 'LR LINKS', color: '#9e9e9e', header: 1, headers: ['LR no', 'Main LR', 'Linked by', 'Date'], widths: [120, 120, 140, 140], cells: {}, text: ['A2:B'], dates: ['D2:D'] },
    { name: 'LOG', color: '#9e9e9e', header: 1, headers: ['Time', 'Who', 'What', 'Entry no', 'Detail'], widths: [150, 140, 120, 90, 420], cells: {}, dates: ['A2:A'] },
    { name: 'LR DATA', color: '#9e9e9e', header: 1, hidden: true, headers: ['LR no', 'Date', 'Customer', 'Branch', 'From', 'To', 'Truck no', 'Bill no', 'Bill date', 'Truck freight ₹', 'TDS ₹', 'Detention ₹', 'Labour ₹', 'Custom & slot ₹', 'Other ₹', 'Commission ₹', 'Billing ₹', 'Extra on bill ₹', 'Bill total ₹', 'Challan no', 'Godown', 'POD received'],
      // Register columns are found by their heading, so it does not matter which office format is pasted.
      // Some rows have no real LR number and share a name (W/G, V/RETURN). The second one becomes W/G/2, so every row keeps its own money.
      // INDIRECT keeps this working when the office deletes rows or replaces the whole GR REGISTER tab.
      cells: { A2: '=LET(hdr,INDIRECT("\'GR REGISTER\'!1:1"),reg,OFFSET(hdr,1,0,ROWS(INDIRECT("\'GR REGISTER\'!A:A"))-1),h,ARRAYFORMULA(TRIM(hdr)),line,SEQUENCE(ROWS(reg)),colm,LAMBDA(n,INDEX(reg,0,MATCH(n,h,0))),' +
        'txt,LAMBDA(n,ARRAYFORMULA(IF(line>0,UPPER(TRIM(IFNA(colm(n),"")&""))))),num,LAMBDA(n,ARRAYFORMULA(IF(line>0,IF(ISNUMBER(colm(n)),colm(n),0)))),dte,LAMBDA(n,ARRAYFORMULA(IF(line>0,IF(ISNUMBER(colm(n)),colm(n),"")))),' +
        'lr,ARRAYFORMULA(SUBSTITUTE(txt("GR NO.")," ","")),srt,SORT(HSTACK(lr,line),1,TRUE,2,TRUE),name,INDEX(srt,0,1),nth,SORT(ARRAYFORMULA(line-MATCH(name,name,0)+1),INDEX(srt,0,2),TRUE),key,ARRAYFORMULA(IF((lr="")+(nth=1),lr,lr&"/"&nth)),' +
        'party,txt("BILLING PARTY"),billed,ARRAYFORMULA(num("GST")+num("OTHER")+num("F.AMT")),' +
        'all,HSTACK(key,dte("Date"),party,txt("BRANCH"),txt("From"),txt("TO"),txt("VEHICLE NO."),txt("BILL NO."),dte("B.DATE"),num("FRIEGHT"),num("TDS"),num("DETENTION"),num("LOADING & UNLOADING"),num("CUSTOM & SLOT CHARGES"),num("N/A"),num("COMMISSION"),num("BILLING"),num("OTHER"),billed,txt("CH. NO."),txt("WAREHOUSE"),dte("POD RECEIVED DATE")),' +
        'IFNA(FILTER(all,lr<>"",party<>"",party<>"CANCEL"),""))' }, days: ['B2:B', 'I2:I', 'V2:V'] }
  ];
  TABS.forEach(function (t) { if (t.totals) t.totals.split('').forEach(function (c) { t.cells[c + '2'] = total(c); }); });
  return { EXP: EXP, TABS: TABS };
})();
if (typeof module !== 'undefined') module.exports = Spec;
