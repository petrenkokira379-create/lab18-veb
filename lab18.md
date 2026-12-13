# Лабораторна робота №18
**Тема:** Поглиблена робота з об’єктами — деструктуризація, поверхневе та глибоке копіювання, організація та форматування даних для підготовки до роботи з бекендом.  
**Виконала:** Петренко Кіра, група КН-25  
**Проєкт:** Інтернет-магазин «TechShop»

---

## 1. Реалізація ключових функцій та класу `OrderProcessingService`

### Перетворення ключів у `snake_case` (`convertKeysToSnakeCase`)
Функція рекурсивно обходить масиви та об’єкти (не змінюючи екземпляри `Date`), розбиває пари ключ-значення через `Object.entries()`, переводить назви полів у формат `snake_case` і збирає новий об’єкт за допомогою `Object.fromEntries()`.

```javascript
function toSnakeCase(str) {
  return str.replace(/([A-Z])/g, '_$1').toLowerCase();
}

function convertKeysToSnakeCase(data) {
  if (Array.isArray(data)) {
    return data.map((item) => convertKeysToSnakeCase(item));
  }

  if (data !== null && typeof data === 'object' && !(data instanceof Date)) {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        toSnakeCase(key),
        convertKeysToSnakeCase(value)
      ])
    );
  }

  return data;
}
```

### Рекурсивне заморожування (`deepFreeze`)
На відміну від поверхневого `Object.freeze()`, функція `deepFreeze()` проходить по всіх власних властивостях об’єкта через `Object.getOwnPropertyNames()` та рекурсивно заморожує всі вкладені об’єкти й масиви, роблячи створений DTO повністю незмінним.

```javascript
function deepFreeze(targetObject) {
  if (targetObject === null || typeof targetObject !== 'object') {
    return targetObject;
  }

  const propNames = Object.getOwnPropertyNames(targetObject);

  for (const name of propNames) {
    const value = targetObject[name];
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }

  return Object.freeze(targetObject);
}
```

### Формування захищеного DTO (`buildOrderDTO`)
Метод ізолює кошик через `structuredClone()`, виконує деструктуризацію полів форми з перейменуванням та значеннями за замовчуванням, санітизує рядки й числа, видаляє порожні `null`-властивості, переводить ключі в `snake_case` та заморожує результат.

```javascript
buildOrderDTO(rawFormData, rawCartItems) {
  const safeCart = structuredClone(rawCartItems);

  if (!Array.isArray(safeCart) || safeCart.length === 0) {
    throw new Error('Неможливо оформити порожнє замовлення!');
  }

  const {
    client_name: rawName = '',
    client_phone: rawPhone = '',
    client_email: rawEmail = '',
    delivery_city: rawCity = '',
    delivery_branch: rawBranch = '',
    payment_type: rawPayment = 'card_online',
    order_comment: rawComment = '',
    promo_code: rawPromo = ''
  } = rawFormData || {};

  const cleanCustomer = {
    fullName: rawName.trim(),
    phone: rawPhone.replace(/[^\d+]/g, '').trim(),
    email: rawEmail.trim().toLowerCase()
  };

  if (!cleanCustomer.fullName || cleanCustomer.phone.length < 10) {
    throw new Error('Перевірте коректність імені та номера телефону!');
  }

  const paymentMethod = this.allowedPaymentMethods.includes(rawPayment)
    ? rawPayment
    : 'card_online';

  const cleanItems = safeCart.map(({ id, quantity = 1, price }) => {
    const parsedQty = Number.parseInt(quantity, 10);
    const parsedPrice = Number.parseFloat(price);

    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      throw new Error(`Некоректна кількість товару з ID ${id}`);
    }

    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      throw new Error(`Некоректна ціна товару з ID ${id}`);
    }

    return {
      productId: id,
      quantity: parsedQty,
      clientUnitCost: Number(parsedPrice.toFixed(2))
    };
  });

  const parsedBranch = Number.parseInt(rawBranch, 10);
  const rawDelivery = {
    city: rawCity.trim(),
    branchId: Number.isInteger(parsedBranch) && parsedBranch > 0 ? parsedBranch : null
  };

  const cleanDelivery = Object.fromEntries(
    Object.entries(rawDelivery).filter(([_, value]) => value !== null)
  );

  const clientOrderObject = {
    customer: cleanCustomer,
    delivery: cleanDelivery,
    paymentMethod,
    comment: rawComment.trim() || null,
    promoCode: rawPromo.trim() ? rawPromo.trim().toUpperCase() : null,
    items: cleanItems,
    currency: this.currency,
    clientTimestamp: new Date().toISOString()
  };

  const sanitizedOrder = Object.fromEntries(
    Object.entries(clientOrderObject).filter(([_, value]) => value !== null)
  );

  const serverPayloadDTO = convertKeysToSnakeCase(sanitizedOrder);
  return deepFreeze(serverPayloadDTO);
}
```

### Обробник відправки форми (`submit`)
Збирає дані через `FormData`, передає їх у `OrderProcessingService`, виводить сформований JSON у панель попереднього перегляду та консоль і безпечно розбирає відповідь сервера через `parseServerResponse()`.

```javascript
checkoutForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = Object.fromEntries(new FormData(checkoutForm).entries());

  try {
    const orderDTO = orderService.buildOrderDTO(formData, cart);
    const requestConfig = orderService.prepareRequestPayload(orderDTO);
    const formattedJson = JSON.stringify(orderDTO, null, 2);
    lastGeneratedDtoJson = formattedJson;
    window.lastOrderDTO = orderDTO;

    console.log('ЛР №18 — Заморожений DTO:', orderDTO);
    console.log('ЛР №18 — Payload для fetch():', requestConfig);

    if (dtoPreviewOutput) {
      dtoPreviewOutput.textContent = formattedJson;
    }

    const mockServerResponse = {
      success: true,
      status: 201,
      data: {
        order_id: `ORD-${Date.now()}`,
        created_at: new Date().toISOString()
      }
    };

    const result = orderService.parseServerResponse(mockServerResponse);

    if (result.success) {
      alert(result.confirmationMessage);
      cart = [];
      saveCartToStorage();
      updateCartSummary();
      renderCartItems();
      sessionStorage.removeItem(STORAGE_KEYS.DRAFT);
      checkoutForm.reset();
    } else {
      alert(result.error);
    }
  } catch (error) {
    console.error('Помилка підготовки замовлення:', error.message);
    alert(error.message);
  }
});
```

---

## 2. Скріншоти тестування в Chrome DevTools

1. **Результат виконання `runCopyExperiment()` у консолі DevTools:**  
   ![Експеримент копіювання](screenshots/copy_experiment.png)

2. **Панель попереднього перегляду згенерованого DTO у форматі `snake_case`:**  
   ![Прев'ю DTO](screenshots/dto_preview.png)

3. **Перевірка `Object.isFrozen()` на вкладених полях DTO та обробки помилок:**  
   ![Перевірка deepFreeze](screenshots/deep_freeze_check.png)

---

## 3. Додаткові завдання

У проєкті реалізовано всі чотири додаткові завдання:

1. **Зворотна конвертація `toCamelCase()` та `convertKeysToCamelCase()`:** перетворює серверні ключі формату `snake_case` у клієнтський `camelCase` всередині методу `parseServerResponse()`.
2. **Очищення об’єкта товару для кошика (`sanitizeProductForCart(product)`):** за допомогою Rest-оператора відсікає важкі поля `description` та `rating` перед записом у `localStorage`.
3. **Утиліта порівняння об’єктів `diffObjects(prevObj, nextObj)`:** за допомогою `Object.entries()` та `Object.hasOwn()` повертає об’єкт лише зі зміненими властивостями.
4. **Кнопка «Копіювати JSON DTO»:** використовує `navigator.clipboard.writeText()` для копіювання сформованого JSON у буфер обміну.

```javascript
function sanitizeProductForCart(product) {
  const { description, rating, ...cartSnapshot } = product;
  return {
    ...cartSnapshot,
    quantity: 1
  };
}

function diffObjects(prevObj = {}, nextObj = {}) {
  const changedEntries = Object.entries(nextObj).filter(([key, nextValue]) => {
    if (!Object.hasOwn(prevObj, key)) {
      return true;
    }
    return prevObj[key] !== nextValue;
  });

  return Object.fromEntries(changedEntries);
}
```

Перевірка додаткових утиліт у консолі DevTools:  
![Додаткові завдання](screenshots/extra_tasks.png)

---

## 4. Відповіді на контрольні запитання

1. **У чому полягає різниця між стеком (Stack) і купою (Heap) у JavaScript та чому `===` для двох однакових за вмістом об’єктів повертає `false`?**  
   У стеку (`Stack`) зберігаються примітивні значення (`number`, `string`, `boolean`, `null`, `undefined`, `symbol`, `bigint`) та посилання (адреси пам’яті) на об’єкти. Самі об’єкти, масиви та функції розміщуються в динамічній пам’яті — купі (`Heap`). Оператор `===` для об’єктів порівнює не їхній внутрішній вміст, а посилання у стеку; оскільки два окремо створені об’єкти лежать за різними адресами в купі, результат порівняння дорівнює `false`.

2. **Чому `const obj = { ... }` дозволяє змінювати властивості об’єкта `obj`, і чим `Object.freeze()` відрізняється від `deepFreeze()`?**  
   Ключове слово `const` захищає від переприсвоєння саму змінну (посилання у стеку), але не блокує вміст об’єкта в купі. Метод `Object.freeze()` виконує лише поверхневе заморожування першого рівня властивостей, тому вкладені об’єкти та масиви все одно можна змінювати. Функція `deepFreeze()` рекурсивно обходить усі вкладені об’єкти й заморожує кожен рівень ієрархії.

3. **У яких випадках достатньо поверхневого копіювання (`{ ...obj }`, `Object.assign()`), а коли обов’язково використовувати глибоке копіювання?**  
   Поверхневого копіювання достатньо для плоских об’єктів, усі властивості яких є примітивами (наприклад, `catalogState` з фільтрами). Якщо об’єкт містить вкладені об’єкти або масиви (наприклад, `cart` із товарами чи замовлення з об’єктом `customer`), обов’язково потрібне глибоке копіювання, інакше зміна вкладеної властивості в копії пошкодить оригінал через спільне посилання.

4. **Які обмеження має клонування через `JSON.parse(JSON.stringify())` і які переваги надає нативна функція `structuredClone()`?**  
   Серіалізація через `JSON` перетворює об’єкти `Date` на рядки, видаляє властивості зі значенням `undefined`, функції та символи, перетворює `NaN` і `Infinity` на `null` та падає з помилкою при циклічних посиланнях. Нативна функція `structuredClone()` коректно зберігає типи `Date`, `RegExp`, `Map`, `Set`, `ArrayBuffer`, не видаляє ключі зі значенням `undefined` і підтримує циклічні посилання.

5. **Навіщо при роботі з об’єктом `Object.entries()` та `Object.fromEntries()` поєднують із методами масивів `.map()` і `.filter()`?**  
   Об’єкти не мають вбудованих методів ітерації та фільтрації як масиви. `Object.entries(obj)` перетворює об’єкт на масив пар `[ключ, значення]`, до якого зручно застосовувати `.filter()` (наприклад, для видалення `null`-полів або пошуку відмінностей у `diffObjects()`) та `.map()` (наприклад, для перейменування ключів у `snake_case`), після чого `Object.fromEntries()` збирає оброблений масив пар назад у новий об’єкт.

6. **Як працює патерн Options Object у конструкторі або параметрах функції та яку роль у ньому відіграє значення за замовчуванням `= {}`?**  
   Патерн Options Object дозволяє передавати налаштування у вигляді одного об’єкта замість довгого списку позиційних аргументів, одразу застосовуючи деструктуризацію з дефолтними значеннями для окремих параметрів. Значення за замовчуванням `= {}` для самого параметра гарантує, що виклик `new OrderProcessingService()` без аргументів не викличе помилку `TypeError: Cannot destructure property of 'undefined'`.

7. **Що таке DTO (Data Transfer Object), навіщо перед відправкою на бекенд видаляти візуальні поля інтерфейсу, санітизувати типи та транслювати ключі з `camelCase` у `snake_case`?**  
   DTO (Data Transfer Object) — це стандартизований обєкт передачі даних між клієнтом і сервером, який містить лише необхідні бізнес-дані без методів і зайвого стану UI. Видалення полів інтерфейсу (`image`, `description`, `rating`) зменшує обсяг трафіку, санітизація гарантує валідні типи (`number` замість рядків, очищені пробіли й телефон), а переклад ключів у `snake_case` узгоджує контракт із REST API та базами даних бекенда.

8. **Чому для перевірки наявності ключа у відповіді сервера варто використовувати `Object.hasOwn(obj, key)`, а для читання вкладених полів — оператори `?.` та `??`?**  
   Статичний метод `Object.hasOwn(obj, key)` працює безпечно навіть із об’єктами, створеними без прототипу (`Object.create(null)`), де виклик `obj.hasOwnProperty()` спричинив би `TypeError`. Оператор опціонального ланцюжка `?.` запобігає падінню скрипта при зверненні до властивостей неіснуючих вкладених об’єктів (`rawJsonResponse?.data?.order_id`), а оператор нульового злиття `??` підставляє резервне значення лише для `null` або `undefined`, не затираючи валідні `0` чи `false`.